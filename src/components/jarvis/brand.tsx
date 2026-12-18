import { Link } from '@tanstack/react-router';
export function Mark({className = ''}: {className?: string}) {
 return <svg className={className} viewBox="0 0 40 40" fill="none" aria-hidden="true"><path d="M20 3 35 11.5v17L20 37 5 28.5v-17L20 3Z" stroke="currentColor" strokeWidth="1.5"/><path d="M24 13v12l-5 3-5-3v-4M14 13h10" stroke="currentColor" strokeWidth="2.5"/><path d="m5 11.5 9 5M35 28.5l-8-4" stroke="currentColor"/></svg>;
}
export function Brand() {return <Link className="brand" to="/" aria-label="JARVIS AI OS home"><Mark/><span>JARVIS<span className="brand-sub">AI OPERATING SYSTEM</span></span></Link>;}
