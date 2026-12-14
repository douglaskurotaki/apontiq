/** Text a repository's history or an agent names can carry a line break, a terminal escape or a bidi override. */
export function printable(text: string): string {
  return text.replace(/[\u0000-\u001f\u007f-\u009f‪-‮⁦-⁩]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`);
}
