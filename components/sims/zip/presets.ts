/** Sample texts for the DEFLATE sim; a plain module so server pages can read them too. */
export const DEFLATE_PRESETS: { id: string; label: string; text: string }[] = [
  { id: "repeats", label: "Repeats", text: "abcabcabcabcabcabcabcabcabcabc" },
  { id: "prose", label: "A sentence", text: "to be or not to be, that is the question: to be or not to be" },
  { id: "log", label: "Log lines", text: "GET /a 200\nGET /b 200\nGET /c 404\nGET /a 200\nGET /b 200\nGET /c 404\n" },
  { id: "unique", label: "No repeats", text: "The quick brown fox jumps over the lazy dog" },
];
