// Closing a fabric slip with rolls still waiting (17 Dec 2026, migration 130; owner: "Both store or cutting can close slip"): the
// rolls not taken stay in the store, still held for the order; the slip is received if cutting took any roll, else cancelled.
import { useState } from 'react';
import { Lock } from 'lucide-react';
import Modal from '../../shared/Modal';
import { materialIssueApi } from '../api/materialIssueApi';
import { apiError } from '../api/mastersApi';
import { PrimaryButton, SecondaryButton, Field, inputCls } from '../components/ui';

// slip: { id, issue_no, pending, taken } (pending / taken: roll counts)
export default function CloseSlipDialog({ slip, onClose, onClosed }) {
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const submit = async (e) => {
        e.preventDefault();
        setBusy(true); setError('');
        try { const res = await materialIssueApi.closeSlip(slip.id, reason.trim()); onClosed(res.data); } catch (err) { setError(apiError(err, 'The slip could not be closed.')); } finally { setBusy(false); }
    };
    return (
        <Modal title={`Close ${slip.issue_no}?`} onClose={onClose}>
            <form className="space-y-3 w-full max-w-lg" onSubmit={submit}>
                <p className="text-sm text-slate-700">
                    {slip.pending} roll{slip.pending === 1 ? '' : 's'} not taken stay in the store, still held for the order — the store can put them on a new slip later.
                    {' '}{slip.taken ? `The ${slip.taken} roll${slip.taken === 1 ? '' : 's'} cutting took stay taken; the slip is marked received.` : 'Cutting took nothing, so the slip is cancelled.'}
                </p>
                <Field label="Why close it *" hint="e.g. shade not right for this lay, cutting has enough for now, wrong fabric on the slip."><input className={inputCls} value={reason} onChange={e => setReason(e.target.value)} maxLength={500} autoFocus /></Field>
                {error && <p className="text-sm font-semibold text-rose-700">{error}</p>}
                <div className="flex gap-2"><PrimaryButton type="submit" busy={busy} disabled={busy || !reason.trim()}><Lock size={14} /> Close the slip</PrimaryButton><SecondaryButton type="button" onClick={onClose}>Back</SecondaryButton></div>
            </form>
        </Modal>
    );
}
