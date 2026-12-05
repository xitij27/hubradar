import { createCn } from "cn/config"

// The type scale in index.css (text-micro … text-hero) is custom; tell the merger these are font sizes, otherwise it
// reads them as text colours and drops `text-paper` or `text-cost` beside them.
export const cn = createCn({
  extend: { classGroups: { "font-size": [{ text: ["micro", "caption", "meta", "body", "lead", "title", "hero"] }] } },
})
