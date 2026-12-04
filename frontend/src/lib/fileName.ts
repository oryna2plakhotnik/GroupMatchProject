const EXTENSION = /^(.+?)(\.[A-Za-z0-9]{1,8})$/;

/** Ділить назву на основу й розширення, щоб при обрізанні назви розширення лишалося видимим. */
export function splitFileName(name: string): { base: string; ext: string } {
  const match = EXTENSION.exec(name);
  return match ? { base: match[1] ?? name, ext: match[2] ?? "" } : { base: name, ext: "" };
}
