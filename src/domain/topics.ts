import { levels, type ProblemDetails } from "./model";

type Level = (typeof levels)[number];

// Local suggestions for common URL slugs. The vocabulary follows
// https://neetcode.io/practice/practice/neetcode150. Aliases share display
// suggestions only. Each site keeps its own stored labels and review history.
const groups: Record<string, Partial<Record<Level, string[]>>> = {
  "Arrays & Hashing": {
    Easy: [
      "two-sum",
      "two-integer-sum",
      "contains-duplicate",
      "duplicate-integer",
      "valid-anagram",
      "is-anagram",
    ],
    Medium: [
      "group-anagrams",
      "anagram-groups",
      "top-k-frequent-elements",
      "top-k-elements-in-list",
      "product-of-array-except-self",
      "products-of-array-discluding-self",
      "valid-sudoku",
      "encode-and-decode-strings",
      "string-encode-and-decode",
      "longest-consecutive-sequence",
    ],
  },
  "Two Pointers": {
    Easy: ["valid-palindrome", "is-palindrome"],
    Medium: [
      "3sum",
      "three-sum",
      "two-sum-ii-input-array-is-sorted",
      "two-integer-sum-ii",
      "container-with-most-water",
      "max-water-container",
    ],
    Hard: ["trapping-rain-water"],
  },
  "Sliding Window": {
    Easy: ["best-time-to-buy-and-sell-stock", "buy-and-sell-crypto"],
    Medium: [
      "longest-substring-without-repeating-characters",
      "longest-substring-without-duplicates",
      "longest-repeating-character-replacement",
      "permutation-in-string",
    ],
    Hard: ["minimum-window-substring", "sliding-window-maximum"],
  },
  "Binary Search": {
    Easy: ["binary-search"],
    Medium: [
      "search-a-2d-matrix",
      "search-2d-matrix",
      "koko-eating-bananas",
      "eating-bananas",
      "find-minimum-in-rotated-sorted-array",
      "search-in-rotated-sorted-array",
      "find-target-in-rotated-sorted-array",
      "time-based-key-value-store",
    ],
    Hard: ["median-of-two-sorted-arrays"],
  },
  "Linked List": {
    Easy: [
      "reverse-linked-list",
      "merge-two-sorted-lists",
      "merge-sorted-lists",
      "linked-list-cycle",
    ],
    Medium: [
      "reorder-list",
      "remove-nth-node-from-end-of-list",
      "remove-node-from-end-of-linked-list",
      "copy-list-with-random-pointer",
      "add-two-numbers",
      "find-the-duplicate-number",
      "find-duplicate-integer",
      "lru-cache",
    ],
    Hard: [
      "merge-k-sorted-lists",
      "reverse-nodes-in-k-group",
      "reverse-nodes-in-k-group-in-linked-list",
    ],
  },
  Stack: {
    Easy: ["valid-parentheses", "validate-parentheses"],
    Medium: [
      "min-stack",
      "evaluate-reverse-polish-notation",
      "daily-temperatures",
      "car-fleet",
    ],
    Hard: [
      "largest-rectangle-in-histogram",
      "largest-rectangle-in-a-histogram",
    ],
  },
  Trees: {
    Easy: [
      "invert-binary-tree",
      "maximum-depth-of-binary-tree",
      "depth-of-binary-tree",
      "diameter-of-binary-tree",
      "balanced-binary-tree",
      "same-tree",
      "subtree-of-another-tree",
      "sub-tree",
    ],
    Medium: [
      "lowest-common-ancestor-of-a-binary-search-tree",
      "lowest-common-ancestor-in-binary-search-tree",
      "binary-tree-level-order-traversal",
      "level-order-traversal-of-binary-tree",
      "binary-tree-right-side-view",
      "count-good-nodes-in-binary-tree",
      "good-nodes-in-binary-tree",
      "validate-binary-search-tree",
      "valid-binary-search-tree",
      "kth-smallest-element-in-a-bst",
      "kth-smallest-integer-in-bst",
      "construct-binary-tree-from-preorder-and-inorder-traversal",
      "binary-tree-from-preorder-and-inorder-traversal",
    ],
    Hard: [
      "binary-tree-maximum-path-sum",
      "binary-tree-max-path-sum",
      "serialize-and-deserialize-binary-tree",
    ],
  },
  Tries: {
    Medium: [
      "implement-trie-prefix-tree",
      "implement-prefix-tree",
      "design-add-and-search-words-data-structure",
      "design-word-search-data-structure",
    ],
    Hard: ["word-search-ii", "find-words-in-a-board-of-characters"],
  },
  Backtracking: {
    Medium: [
      "subsets",
      "subsets-ii",
      "combination-sum",
      "combination-sum-ii",
      "permutations",
      "word-search",
      "palindrome-partitioning",
      "letter-combinations-of-a-phone-number",
      "combinations-of-a-phone-number",
      "generate-parentheses",
      "generate-parenthesis",
    ],
    Hard: ["n-queens"],
  },
  "Heap / Priority Queue": {
    Easy: [
      "kth-largest-element-in-a-stream",
      "kth-largest-integer-in-a-stream",
      "last-stone-weight",
    ],
    Medium: [
      "k-closest-points-to-origin",
      "k-closest-points-to-the-origin",
      "kth-largest-element-in-an-array",
      "kth-largest-element-in-a-list",
      "task-scheduler",
      "design-twitter",
      "design-twitter-feed",
    ],
    Hard: ["find-median-from-data-stream", "find-median-in-a-data-stream"],
  },
  Graphs: {
    Medium: [
      "number-of-islands",
      "count-number-of-islands",
      "clone-graph",
      "max-area-of-island",
      "max-area-of-islands",
      "pacific-atlantic-water-flow",
      "rotting-oranges",
      "rotting-fruit",
      "walls-and-gates",
      "islands-and-treasure",
      "course-schedule",
      "course-schedule-ii",
      "redundant-connection",
      "number-of-connected-components-in-an-undirected-graph",
      "count-connected-components",
      "graph-valid-tree",
      "valid-tree",
      "surrounded-regions",
    ],
    Hard: ["word-ladder"],
  },
  "Advanced Graphs": {
    Medium: [
      "min-cost-to-connect-all-points",
      "network-delay-time",
      "cheapest-flights-within-k-stops",
      "cheapest-flight-path",
    ],
    Hard: [
      "reconstruct-itinerary",
      "swim-in-rising-water",
      "alien-dictionary",
      "foreign-dictionary",
    ],
  },
  "1-D Dynamic Programming": {
    Easy: ["climbing-stairs", "min-cost-climbing-stairs"],
    Medium: [
      "house-robber",
      "house-robber-ii",
      "longest-palindromic-substring",
      "palindromic-substrings",
      "count-palindromic-substrings",
      "decode-ways",
      "coin-change",
      "maximum-product-subarray",
      "word-break",
      "longest-increasing-subsequence",
      "partition-equal-subset-sum",
    ],
  },
  "2-D Dynamic Programming": {
    Medium: [
      "unique-paths",
      "count-paths",
      "longest-common-subsequence",
      "best-time-to-buy-and-sell-stock-with-cooldown",
      "buy-and-sell-crypto-with-cooldown",
      "coin-change-ii",
      "target-sum",
      "interleaving-string",
      "edit-distance",
    ],
    Hard: [
      "longest-increasing-path-in-a-matrix",
      "distinct-subsequences",
      "burst-balloons",
      "regular-expression-matching",
    ],
  },
  Greedy: {
    Medium: [
      "maximum-subarray",
      "jump-game",
      "jump-game-ii",
      "gas-station",
      "hand-of-straights",
      "merge-triplets-to-form-target-triplet",
      "partition-labels",
      "valid-parenthesis-string",
    ],
  },
  Intervals: {
    Easy: ["meeting-rooms"],
    Medium: [
      "insert-interval",
      "merge-intervals",
      "non-overlapping-intervals",
      "meeting-rooms-ii",
    ],
    Hard: ["minimum-interval-to-include-each-query"],
  },
  "Bit Manipulation": {
    Easy: [
      "single-number",
      "number-of-1-bits",
      "counting-bits",
      "reverse-bits",
      "missing-number",
    ],
    Medium: ["sum-of-two-integers", "reverse-integer"],
  },
  "Math & Geometry": {
    Easy: ["happy-number", "plus-one"],
    Medium: [
      "rotate-image",
      "spiral-matrix",
      "set-matrix-zeroes",
      "powx-n",
      "multiply-strings",
      "detect-squares",
    ],
  },
};

export const topics = Object.keys(groups);
const index = new Map<string, { topic: string; level: Level }>();
for (const [topic, buckets] of Object.entries(groups)) {
  for (const level of levels) {
    for (const slug of buckets[level] ?? []) index.set(slug, { topic, level });
  }
}

export function suggestion(slug: string) {
  return index.get(slug.replace(/^neetcode:/, ""));
}

const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const aliases = new Map<string, string>(topics.map((t) => [normalize(t), t]));
for (const alias of [
  "arrays",
  "hashing",
  "hashmap",
  "hashtable",
  "arraysandhashing",
])
  aliases.set(alias, "Arrays & Hashing");
aliases.set("heap", "Heap / Priority Queue");
aliases.set("priorityqueue", "Heap / Priority Queue");
aliases.set("1ddp", "1-D Dynamic Programming");
aliases.set("2ddp", "2-D Dynamic Programming");

export function topicFor(p: ProblemDetails) {
  const pattern = p.primaryPattern.trim();
  return pattern
    ? (aliases.get(normalize(pattern)) ?? pattern)
    : (suggestion(p.slug)?.topic ?? "Unclassified");
}
