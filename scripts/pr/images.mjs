// PR の説明の本文から、手元の画像への参照（![説明](before.png) など）を取り出す。URL と絶対パスは除く。

/** @param {string} body @returns {string[]} 本文に出てくる順。同じものは1回だけ */
export function localImages(body) {
  const found = [];
  for (const m of body.matchAll(/!\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) {
    const path = m[1];
    if (/^[a-z][a-z0-9+.-]*:/i.test(path) || path.startsWith('/') || path.startsWith('#')) continue;
    if (!found.includes(path)) found.push(path);
  }
  return found;
}
