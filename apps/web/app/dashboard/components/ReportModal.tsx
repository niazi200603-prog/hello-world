'use client';

import { useState } from 'react';
import { Shield, X } from 'lucide-react';
import { supabase } from '../../../lib/supabase';

interface ReportModalProps {
  currentUser: { id: string };
  targetUserId: string;
  targetUsername?: string;
  onClose: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export default function ReportModal({
  currentUser,
  targetUserId,
  targetUsername,
  onClose,
  onNotify,
}: ReportModalProps) {
  const [reason, setReason] = useState('Harassment or Bullying');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const reasons = [
    'Harassment or Bullying',
    'Spam or Commercial Solicitation',
    'Inappropriate Content / Nudity',
    'Fake Profile or Impersonation',
    'Hate Speech or Offensive Language',
    'Other Safety Concern',
  ];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setSubmitting(true);
    try {
      // Try inserting into user_reports_v2 (migration 0007) or fallback to user_reports
      const reportPayload = {
        reporter_id: currentUser.id,
        target_id: targetUserId,
        reason,
        details: details.trim() || null,
      };

      let { error } = await supabase.from('user_reports_v2').insert(reportPayload);
      if (error) {
        // Fallback to user_reports if v2 table not present
        const { error: err2 } = await supabase.from('user_reports').insert({
          reporter_id: currentUser.id,
          target_user_id: targetUserId,
          reason,
          details: details.trim() || null,
        });
        if (err2) throw err2;
      }

      onNotify('Report submitted successfully. Thank you for keeping HELLO WORLD safe.');
      onClose();
    } catch (err: any) {
      onNotify(err?.message || 'Failed to submit report', true);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl bg-[#181820] p-6 text-white shadow-2xl border border-white/10">
        <div className="flex items-center justify-between pb-4 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <Shield className="text-red-400" size={20} />
            <h3 className="text-lg font-bold">
              Report {targetUsername ? `@${targetUsername}` : 'User'}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white transition"
          >
            <X size={18} />
          </button>
        </div>

        <p className="mt-4 text-xs text-zinc-400">
          Reports are confidential and reviewed by our moderation team. False reporting may lead to account restrictions.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">Reason for Report</label>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full rounded-xl bg-[#22222d] border border-white/10 px-3 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
            >
              {reasons.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">Additional Details (Optional)</label>
            <textarea
              rows={3}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Provide context or links..."
              className="w-full rounded-xl bg-[#22222d] border border-white/10 p-3 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-indigo-500 resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2.5 text-xs font-semibold text-zinc-300 hover:bg-white/10 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-red-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50 transition shadow-lg shadow-red-600/20"
            >
              {submitting ? 'Submitting...' : 'Submit Report'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
