import { useState, type FormEvent } from 'react';
import { api, errorText } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { getLang, t } from '../../i18n/i18n';
import { ErrorNote, Loading, Modal } from '../ui';
import { btn, inputClass } from '../styles';
import type { CoachData } from './AdaptiveCoach';
import { href } from '../../router';

/** Logs today's fatigue and pain. Plan settings are not here: a runner cannot change those on Igno planas. */
export function CoachCheckIn({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const read = useApi<CoachData>('/api/adaptive-coach');
  const lt = getLang() === 'lt', l = (a: string, b: string) => (lt ? a : b);
  const [pain, setPain] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState<string>();
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fatigue = Number(new FormData(e.currentTarget).get('fatigue'));
    setBusy(true);
    setError(undefined);
    try {
      await api('/api/adaptive-coach/check-in', { method: 'POST', json: { fatigue, pain } });
      onSaved();
      onClose();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }
  return <Modal title={l('Kaip jautiesi šiandien?', 'How do you feel today?')} onClose={onClose}>
    <ErrorNote message={read.error} onRetry={read.reload}/>
    {!read.data ? <Loading/> : !read.data.profile ?
      <a href={href.adaptiveCoach} onClick={onClose} className={btn.primary}>{l('Užpildyti trenerio profilį', 'Complete coach profile')}</a> :
      <form onSubmit={submit} className="space-y-5">
        <ErrorNote message={error}/>
        <div className="center-grid">
          <label>{l('Nuovargis šiandien', 'Fatigue today')}<select name="fatigue" required defaultValue="" className={inputClass}><option value="" disabled>{l('Pasirink', 'Select')}</option>{[1,2,3,4,5].map(n=><option key={n} value={n}>{n} / 5</option>)}</select></label>
          <label>{l('Skausmas', 'Pain')}<select required className={inputClass} value={pain} onChange={e=>setPain(e.target.value)}><option value="" disabled>{l('Pasirink', 'Select')}</option>{[['none','Nėra','None'],['mild','Nedidelis','Mild'],['worsening','Stiprėja','Worsening'],['gait','Keičia žingsnį','Changes gait'],['urgent','Krūtinės skausmas / alpimas / stiprus dusulys','Chest pain / fainting / severe breathlessness']].map(([v,a,b])=><option key={v} value={v}>{l(a,b)}</option>)}</select></label>
        </div>
        {pain==='urgent'&&<p role="alert" className="text-error">{l('Nesitreniruok. Jei simptomai jaučiami dabar, kreipkis skubios pagalbos.','Do not train. If symptoms are present now, seek urgent help.')}</p>}
        <button className={btn.primary} disabled={busy}>{busy?t('Saving…'):t('Save')}</button>
      </form>}
  </Modal>;
}
