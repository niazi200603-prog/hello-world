'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Users, Send, MessageSquare } from 'lucide-react';
import { supabase } from '../../../lib/supabase';

interface MessageRow {
  id: string;
  body: string | null;
  created_at: string;
  sender_id: string;
  sender?: {
    display_name: string;
    username: string;
    avatar_url: string | null;
  };
}

export default function GroupDetailClient({ currentUser, groupId }: { currentUser: any; groupId: string }) {
  const [group, setGroup] = useState<any>(null);
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    fetchGroupAndMessages();
  }, [groupId]);

  async function fetchGroupAndMessages() {
    if (!supabase) return;
    setLoading(true);
    try {
      const { data: gData, error: gErr } = await supabase
        .from('groups')
        .select('*')
        .eq('id', groupId)
        .single();

      if (gErr) throw gErr;
      setGroup(gData);

      const { data: mData, error: mErr } = await supabase
        .from('messages')
        .select(`
          id,
          body,
          created_at,
          sender_id
        `)
        .eq('conversation_id', groupId)
        .order('created_at', { ascending: true });

      if (!mErr && mData) {
        setMessages(mData as any);
      }
    } catch (err) {
      console.error('Failed to load group details:', err);
    } finally {
      setLoading(false);
    }
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !text.trim()) return;
    setSending(true);
    try {
      const { error } = await supabase.from('messages').insert({
        conversation_id: groupId,
        sender_id: currentUser.id,
        body: text.trim(),
        message_type: 'text',
      });
      if (error) throw error;
      setText('');
      await fetchGroupAndMessages();
    } catch (err) {
      console.error('Failed to send message:', err);
    } finally {
      setSending(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-blue-500" />
      </div>
    );
  }

  if (!group) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6">
        <h2 className="text-xl font-bold mb-2">Group not found</h2>
        <Link href="/groups" className="text-blue-400 hover:underline">Back to Groups</Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col">
      <header className="sticky top-0 z-30 bg-slate-900/90 backdrop-blur border-b border-slate-800 px-6 py-4 flex items-center gap-4">
        <Link href="/groups" className="p-2 hover:bg-slate-800 rounded-xl transition text-slate-400 hover:text-white">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <div>
          <h1 className="text-lg font-bold flex items-center gap-2">
            {group.name}
          </h1>
          <p className="text-xs text-slate-400 capitalize">{group.category} • {group.language_code || 'Global'}</p>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-6 py-8 flex flex-col justify-between">
        <div className="space-y-6 mb-6">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6">
            <h3 className="text-sm font-bold uppercase text-slate-400 mb-2">About this group</h3>
            <p className="text-slate-300 text-sm">{group.description || 'No description provided.'}</p>
          </div>

          <div className="space-y-4">
            <h4 className="text-xs font-bold uppercase text-slate-400 tracking-wider">Discussion</h4>
            {messages.length === 0 ? (
              <div className="text-center py-12 bg-slate-900/50 border border-slate-800 rounded-2xl p-6 text-slate-400">
                <MessageSquare className="w-10 h-10 mx-auto mb-2 opacity-50" />
                <p>No messages yet. Start the conversation!</p>
              </div>
            ) : (
              messages.map((m) => (
                <div key={m.id} className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex items-start gap-3">
                  <div className="w-10 h-10 rounded-full bg-blue-600/20 text-blue-400 flex items-center justify-center font-bold shrink-0">
                    U
                  </div>
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-semibold text-sm">User</span>
                      <span className="text-xs text-slate-500">{new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    </div>
                    <p className="text-slate-300 text-sm whitespace-pre-wrap">{m.body}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <form onSubmit={handleSend} className="sticky bottom-6 bg-slate-900 border border-slate-800 rounded-2xl p-3 flex items-center gap-3 shadow-2xl">
          <input
            type="text"
            placeholder="Type a message to the group..."
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="flex-1 bg-transparent border-none px-3 py-2 text-white placeholder-slate-500 focus:outline-none text-sm"
          />
          <button
            type="submit"
            disabled={sending || !text.trim()}
            className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-medium rounded-xl text-sm transition flex items-center gap-2 disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            <span>Send</span>
          </button>
        </form>
      </main>
    </div>
  );
}
