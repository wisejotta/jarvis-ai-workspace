export function Orb() {
 return <div className="orb-frame" aria-label="Illustration of the JARVIS orchestration core" role="img">
 <div className="orb-cross cross-one"/><div className="orb-cross cross-two"/>
 <span className="orb-caption">COGNITIVE ENGINE / 01</span>
 <svg viewBox="0 0 520 520" className="orb-svg" fill="none" aria-hidden="true">
 <defs><radialGradient id="coreGlow"><stop stopColor="#bce784" stopOpacity=".4"/><stop offset="1" stopColor="#bce784" stopOpacity="0"/></radialGradient><linearGradient id="ringColor"><stop stopColor="#c0ec93"/><stop offset=".5" stopColor="#2e6455"/><stop offset="1" stopColor="#c0ec93"/></linearGradient></defs>
 <circle cx="260" cy="260" r="205" fill="url(#coreGlow)"/>
 <circle cx="260" cy="260" r="202" stroke="currentColor" strokeOpacity=".12" strokeDasharray="2 9"/>
 <circle cx="260" cy="260" r="183" stroke="currentColor" strokeOpacity=".18"/>
 <circle cx="260" cy="260" r="164" stroke="url(#ringColor)" strokeWidth="2" strokeDasharray="70 10 130 20"/>
 {Array.from({length:16},(_,i)=><ellipse key={i} cx="260" cy="260" rx={42+i*7} ry="144" transform={`rotate(${i*11.25} 260 260)`} stroke="url(#ringColor)" strokeOpacity={.16+i*.028} strokeWidth=".75"/>)}
 <circle cx="260" cy="260" r="73" fill="var(--background)" stroke="currentColor" strokeOpacity=".4"/>
 <path d="M278 229v53l-21 12-22-12v-20M235 229h43" stroke="var(--primary)" strokeWidth="6"/>
 <circle cx="260" cy="96" r="4" fill="var(--primary)"/><circle cx="103" cy="308" r="4" fill="var(--primary)"/>
 <path d="M418 218h49v-44M113 374H53v36" stroke="currentColor" strokeOpacity=".4"/>
 </svg>
 <div className="orb-label label-top"><span className="status-dot"/> SPECIALIST NETWORK</div>
 <div className="orb-label label-bottom">HUMAN OVERSIGHT <span>CONNECTED BY DESIGN</span></div>
 <span className="orb-bottom">PLAN → DELEGATE → VERIFY</span></div>;
}
