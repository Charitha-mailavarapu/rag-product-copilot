/** Checks that a quote is really in the text. Small differences in spacing and quote marks are fine. */

const simplify = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u2018\u2019\u201c\u201d"'`*]/g, "")
    .replace(/[\u2010-\u2015]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.,;:!?]+$/, "");

export function isQuoted(quote: string, text: string): boolean {
  const wanted = simplify(quote);
  return wanted.length >= 8 && simplify(text).includes(wanted);
}

/** People answer in a few words, so any length counts, but it must be whole words. */
export function personSaid(quote: string, messages: string[]): boolean {
  const wanted = simplify(quote);
  if (wanted.length < 2) return false;
  return messages.some((m) => ` ${simplify(m).replace(/[^\p{L}\p{N}$%]+/gu, " ")} `.includes(
    ` ${wanted.replace(/[^\p{L}\p{N}$%]+/gu, " ").trim()} `,
  ));
}
