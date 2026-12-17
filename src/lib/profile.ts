import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface Profile {
  displayName: string;
  avatarPath: string | null;
  avatarUrl: string | null;
}

export const profileQuery = (userId: string) =>
  queryOptions({
    queryKey: ["profile", userId],
    queryFn: async (): Promise<Profile> => {
      const { data, error } = await supabase
        .from("profiles")
        .select("display_name, avatar_path")
        .eq("id", userId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      let avatarUrl: string | null = null;
      if (data?.avatar_path) {
        const signed = await supabase.storage.from("avatars").createSignedUrl(data.avatar_path, 3600);
        avatarUrl = signed.data?.signedUrl ?? null;
      }
      return {
        displayName: data?.display_name ?? "",
        avatarPath: data?.avatar_path ?? null,
        avatarUrl,
      };
    },
    staleTime: 30 * 60 * 1000,
  });

export async function saveProfile(userId: string, displayName: string, picture: File | null) {
  let avatarPath: string | undefined;
  if (picture) {
    const ext = picture.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
    avatarPath = `${userId}/avatar-${Date.now()}.${ext}`;
    const upload = await supabase.storage
      .from("avatars")
      .upload(avatarPath, picture, { contentType: picture.type, upsert: true });
    if (upload.error) throw new Error(upload.error.message);
  }
  const { error } = await supabase.from("profiles").upsert({
    id: userId,
    display_name: displayName,
    updated_at: new Date().toISOString(),
    ...(avatarPath ? { avatar_path: avatarPath } : {}),
  });
  if (error) throw new Error(error.message);
}
