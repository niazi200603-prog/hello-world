'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import CallOverlay, { type CallPeer, type CallStatus, type CallType } from './CallOverlay';

interface CallSessionRow {
  id: string;
  conversation_id: string | null;
  caller_id: string;
  callee_id: string;
  call_type: 'voice' | 'video';
  status: 'ringing' | 'accepted' | 'active' | 'declined' | 'ended' | 'missed';
  created_at?: string;
}

/**
 * Global call manager mounted in the authenticated dashboard layout.
 * Subscribes to Supabase Realtime `call_sessions` so incoming calls ring on
 * any tab, owns the incoming-call UI, and drives CallOverlay (full-screen +
 * minimized PiP). Signaling reuses the per-conversation broadcast channel
 * that CallOverlay already speaks; call_sessions rows are the durable log.
 * `hw-start-call-global` CustomEvents {type, peerId?, peer?, conversationId?}
 * start outgoing calls from anywhere outside a chat; CallManager then
 * re-dispatches `hw-start-call` with source:'call-manager' to drive its own
 * CallOverlay instance while the in-chat instance ignores it.
 */
export default function CallManager() {
  const [userId, setUserId] = useState<string | null>(null);
  const [session, setSession] = useState<CallSessionRow | null>(null);
  const [peer, setPeer] = useState<CallPeer | null>(null);
  const [callType, setCallType] = useState<CallType | null>(null);
  const [status, setStatus] = useState<CallStatus>('idle');
  const [minimized, setMinimized] = useState(false);
  const sessionRef = useRef<CallSessionRow | null>(null);
  sessionRef.current = session;
  const statusRef = useRef<CallStatus>(status);
  statusRef.current = status;
  const userIdRef = useRef<string | null>(null);

  const fetchPeer = useCallback(async (peerId: string) => {
    if (!supabase) return;
    const { data } = await supabase.from('profiles')
      .select('id,display_name,username,country_code,avatar_url,photo_url,profile_photo_url')
      .eq('id', peerId).maybeSingle();
    const p = (data || {}) as unknown as Record<string, string | null>;
    setPeer({
      id: peerId,
      display_name: p.display_name || 'Language Partner',
      username: p.username,
      country_code: p.country_code,
      avatar_url: p.avatar_url || p.photo_url || p.profile_photo_url || null,
    });
  }, []);

  const onSession = useCallback((row: CallSessionRow) => {
    const me = userIdRef.current;
    if (!me || (row.caller_id !== me && row.callee_id !== me)) return;
    const isCallee = row.callee_id === me;
    if (row.status === 'ringing' && isCallee) {
      const cur = sessionRef.current;
      if (cur?.id === row.id) return;
      setSession(row);
      setCallType(row.call_type === 'video' ? 'video' : 'voice');
      setStatus('ringing-in');
      setMinimized(false);
      void fetchPeer(row.caller_id);
    } else if (row.status === 'accepted' || row.status === 'active') {
      if (sessionRef.current?.id === row.id && statusRef.current !== 'active') setStatus('connecting');
    } else if (row.status === 'declined' || row.status === 'ended' || row.status === 'missed') {
      if (sessionRef.current?.id === row.id && statusRef.current !== 'idle') {
        // CallOverlay's broadcast path settles the UI; also reset here.
        setTimeout(() => { setSession(null); setPeer(null); setStatus('idle'); setCallType(null); setMinimized(false); }, 2600);
      }
    }
  }, [fetchPeer]);

  useEffect(() => {
    if (!supabase) return;
    const client = supabase;
    let cancelled = false;
    let channel: ReturnType<typeof client.channel> | null = null;
    let pollInterval: NodeJS.Timeout | null = null;

    void (async () => {
      const { data: { user } } = await client.auth.getUser();
      if (cancelled) return;
      userIdRef.current = user?.id || null;
      setUserId(user?.id || null);
      if (!user) return;

      const checkRinging = async () => {
        if (cancelled || !userIdRef.current) return;
        const { data } = await client.from('call_sessions')
          .select('id,conversation_id,caller_id,callee_id,call_type,status,created_at')
          .eq('callee_id', userIdRef.current).eq('status', 'ringing')
          .order('created_at', { ascending: false }).limit(1).maybeSingle();
        if (!cancelled && data) onSession(data as unknown as CallSessionRow);
      };

      // Initial catch
      await checkRinging();

      // Poll every 2 seconds in addition to realtime
      pollInterval = setInterval(() => {
        void checkRinging();
      }, 2000);

      if (!cancelled && user) {
        channel = client.channel(`call-sessions:${user.id}`)
          .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'call_sessions' }, ({ new: row }) => onSession(row as unknown as CallSessionRow))
          .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'call_sessions' }, ({ new: row }) => onSession(row as unknown as CallSessionRow))
          .subscribe();
      }
    })();

    const { data: sub } = client.auth.onAuthStateChange((_e, sess) => {
      userIdRef.current = sess?.user?.id || null;
      setUserId(sess?.user?.id || null);
    });

    return () => {
      cancelled = true;
      if (pollInterval) clearInterval(pollInterval);
      if (channel) void client.removeChannel(channel);
      sub.subscription.unsubscribe();
    };
  }, [onSession]);

  /** Start an outgoing call from anywhere via `hw-start-call` events. */
  const startOutgoing = useCallback(async (detail: { type?: string; peerId?: string; conversationId?: string; peer?: CallPeer }) => {
    const me = userIdRef.current;
    const type: CallType = detail.type === 'video' ? 'video' : 'voice';
    const peerId = detail.peerId || detail.peer?.id;
    const conversationId = detail.conversationId || null;
    if (!me || !peerId) return; // MessagesTab's CallOverlay handles in-chat starts
    if (statusRef.current !== 'idle' && statusRef.current !== 'ended') return;
    if (detail.peer) setPeer(detail.peer); else await fetchPeer(peerId);
    setCallType(type);
    setStatus('ringing-out');
    setMinimized(false);
    let row: CallSessionRow | null = null;
    if (supabase) {
      const { data } = await supabase.from('call_sessions').insert({
        conversation_id: conversationId, caller_id: me, callee_id: peerId, call_type: type, status: 'ringing',
      }).select('id,conversation_id,caller_id,callee_id,call_type,status,created_at').maybeSingle();
      if (data) row = data as unknown as CallSessionRow;
    }
    if (!row) {
      // Pre-0005 / insert failed: keep the call local so broadcast ringing
      // still mounts CallOverlay (persistSession updates simply no-op).
      row = {
        id: `local-${Date.now()}`, conversation_id: conversationId,
        caller_id: me, callee_id: peerId, call_type: type, status: 'ringing',
        created_at: new Date().toISOString(),
      };
    }
    setSession(row);
    // Let the mounted CallOverlay re-render with peer/session, then drive it
    // via hw-start-call (its listener ignores events meant for other peers).
    await new Promise((r) => setTimeout(r, 80));
    window.dispatchEvent(new CustomEvent('hw-start-call', { detail: { type, peerId, conversationId, sessionId: row?.id, source: 'call-manager' } }));
  }, [fetchPeer]);

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<{ type?: string; peerId?: string; conversationId?: string; peer?: CallPeer }>).detail || {};
      void startOutgoing(detail);
    };
    window.addEventListener('hw-start-call-global', handler);
    return () => window.removeEventListener('hw-start-call-global', handler);
  }, [startOutgoing]);

  const handleEnded = useCallback(() => {
    setSession(null); setPeer(null); setStatus('idle'); setCallType(null); setMinimized(false);
  }, []);

  if (!userId) return null;
  const active = session && peer && (status === 'ringing-in' || status === 'ringing-out' || status === 'connecting' || status === 'active');
  if (!active) {
    // Still render a hidden CallOverlay host when MessagesTab drives a call:
    // render nothing here — MessagesTab mounts its own CallOverlay.
    return null;
  }
  return (
    <CallOverlay
      currentUserId={userId}
      conversationId={session.conversation_id}
      peer={peer}
      callType={callType}
      status={status}
      onStatusChange={setStatus}
      onCallTypeChange={setCallType}
      onOutgoingCall={() => undefined}
      onCallEnded={handleEnded}
      minimized={minimized}
      onMinimizedChange={setMinimized}
      sessionId={session.id}
      suppressIncoming={false}
    />
  );
}

