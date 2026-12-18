export const REPO_URL = 'https://github.com/wisejotta/JARVIS-AIOS-repo';
export function pageHead(title: string, description: string) {
 return { meta: [{title: `${title} — JARVIS AI OS`}, {name:'description',content:description}, {property:'og:title',content:`${title} — JARVIS AI OS`}, {property:'og:description',content:description}, {property:'og:type',content:'website'}, {name:'twitter:card',content:'summary_large_image'}] };
}
