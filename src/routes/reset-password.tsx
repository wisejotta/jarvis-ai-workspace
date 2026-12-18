import {createFileRoute,Link} from '@tanstack/react-router';
import {useState,useEffect} from 'react';
import {supabase} from '@/integrations/supabase/client';
import {Brand} from '@/components/jarvis/brand';
import {pageHead} from '@/lib/jarvis-ui';
export const Route=createFileRoute('/reset-password')({head:()=>pageHead('Reset password','Set a new password for your JARVIS account.'),component:Reset});
function Reset(){const [password,setPassword]=useState('');const [recovery,setRecovery]=useState(false);const [done,setDone]=useState(false);const [error,setError]=useState('');const [busy,setBusy]=useState(false);
 useEffect(()=>{setRecovery(new URLSearchParams(window.location.hash.slice(1)).get('type')==='recovery');const {data}=supabase.auth.onAuthStateChange(event=>{if(event==='PASSWORD_RECOVERY')setRecovery(true);});return ()=>data.subscription.unsubscribe();},[]);
 async function submit(event:React.FormEvent){event.preventDefault();setBusy(true);setError('');try{const {error:e}=await supabase.auth.updateUser({password});if(e)throw e;setDone(true);}catch(e){setError(e instanceof Error?e.message:'Password could not be changed.');}finally{setBusy(false);}}
 return <main className="recovery-page"><Brand/><section className="auth-card"><h1>Reset your password.</h1>{done?<><p>Your password has been updated.</p><Link className="btn btn-primary" to="/console">Open console</Link></>:recovery?<form onSubmit={submit}><label className="field">New password<input type="password" autoComplete="new-password" minLength={8} required value={password} onChange={e=>setPassword(e.target.value)}/></label>{error&&<p role="alert" className="form-error">{error}</p>}<button disabled={busy} className="btn btn-primary auth-submit">{busy?'Updating…':'Update password'}</button></form>:<><p>Open the recovery link from your email to set a new password.</p><Link className="text-link" to="/auth">Back to sign in</Link></>}</section></main>;
}
