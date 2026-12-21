import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const supabase = (() => {
  if (!url || !key?.startsWith("sb_publishable_")) return null;
  try { return createClient(url, key); } catch { return null; }
})();
