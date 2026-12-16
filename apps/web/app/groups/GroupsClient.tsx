'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Users, Plus, Search, Globe, ArrowLeft } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { SUPPORTED_LANGUAGES } from '@helloworld/shared';

interface GroupRow {
  id: string;
  name: string;
  description: string | null;
  language_code: string | null;
  category: string;
  avatar_url: string | null;
  created_by: string | null;
  created_at: string;
  member_count?: number;
  is_member?: boolean;
}

export default function GroupsClient({ currentUser }: { currentUser: any }) {
  const router = useRouter();
  const [groups, setGroups] = useState<GroupRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [showCreateModal, setShowCreateModal] = useState(false);

  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newLang, setNewLang] = useState('en');
  const [newCategory, setNewCategory] = useState('general');
  const [creating, setCreating] = useState(false);
  const [notifyMsg, setNotifyMsg] = useState<{ text: string; error?: boolean } | null>(null);

  function notify(text: string, error = false) {
    setNotifyMsg({ text, error });
    setTimeout(() => setNotifyMsg(null), 4000);
  }

  useEffect(() => {
    fetchGroups();
  }, []);

  async function fetchGroups() {
    if (!supabase) return;
    setLoading(true);
    try {
      const { data: grpData, error } = await supabase
        .from('groups')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;

      const { data: memData } = await supabase
        .from('group_members')
        .select('group_id')
        .eq('user_id', currentUser.id);

      const myGroupIds = new Set(memData?.map((m) => m.group_id) || []);

      const formatted: GroupRow[] = (grpData || []).map((g) => ({
        ...g,
        is_member: myGroupIds.has(g.id),
      }));

      setGroups(formatted);
    } catch (err: any) {
      notify(err?.message || 'Failed to load groups', true);
    } finally {
      setLoading(false);
    }
  }

  async function handleJoin(groupId: string, isMember: boolean) {
    if (!supabase) return;
    try {
      if (isMember) {
        const { error } = await supabase
          .from('group_members')
          .delete()
          .eq('group_id', groupId)
          .eq('user_id', currentUser.id);
        if (error) throw error;
        notify('Left group.');
      } else {
        const { error } = await supabase.from('group_members').insert({
          group_id: groupId,
          user_id: currentUser.id,
          role: 'member',
        });
        if (error) throw error;
        notify('Successfully joined group!');
      }
      await fetchGroups();
    } catch (err: any) {
      notify(err?.message || 'Failed to update membership', true);
    }
  }

  async function handleCreateGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    if (!newName.trim() || newName.length < 2) {
      notify('Group name must be at least 2 characters.', true);
      return;
    }

    setCreating(true);
    try {
      const { data, error } = await supabase
        .from('groups')
        .insert({
          name: newName.trim(),
          description: newDesc.trim() || null,
          language_code: newLang || null,
          category: newCategory,
          created_by: currentUser.id,
        })
        .select()
        .single();

      if (error) throw error;

      await supabase.from('group_members').insert({
        group_id: data.id,
        user_id: currentUser.id,
        role: 'admin',
      });

      notify('Group created successfully!');
      setShowCreateModal(false);
      setNewName('');
      setNewDesc('');
      await fetchGroups();
      router.push(`/groups/${data.id}`);
    } catch (err: any) {
      notify(err?.message || 'Failed to create group', true);
    } finally {
      setCreating(false);
    }
  }

  const filtered = groups.filter((g) => {
    const matchesSearch =
      g.name.toLowerCase().includes(search.toLowerCase()) ||
      (g.description && g.description.toLowerCase().includes(search.toLowerCase()));
    const matchesCat = categoryFilter === 'all' || g.category === categoryFilter;
    return matchesSearch && matchesCat;
  });

  return (
    <div className="min-h-screen bg-slate-950 text-white pb-20">
      <header className="sticky top-0 z-30 bg-slate-900/90 backdrop-blur border-b border-slate-800 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link href="/" className="p-2 hover:bg-slate-800 rounded-xl transition text-slate-400 hover:text-white">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div className="flex items-center gap-2">
            <Users className="w-6 h-6 text-blue-500" />
            <h1 className="text-xl font-bold">Language Study Groups</h1>
          </div>
        </div>
        <button
          onClick={() => setShowCreateModal(true)}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white font-medium rounded-xl transition shadow-lg shadow-blue-600/20"
        >
          <Plus className="w-4 h-4" />
          <span>Create Group</span>
        </button>
      </header>

      {notifyMsg && (
        <div className={`fixed top-20 right-6 z-50 px-4 py-3 rounded-xl shadow-xl text-sm font-medium ${notifyMsg.error ? 'bg-red-600 text-white' : 'bg-emerald-600 text-white'}`}>
          {notifyMsg.text}
        </div>
      )}

      <main className="max-w-6xl mx-auto px-6 py-8">
        <div className="flex flex-col md:flex-row gap-4 mb-8">
          <div className="relative flex-1">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
            <input
              type="text"
              placeholder="Search groups by name or topic..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-slate-900 border border-slate-800 rounded-2xl pl-12 pr-4 py-3 text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 transition"
            />
          </div>
          <div className="flex gap-2 overflow-x-auto pb-2 md:pb-0">
            {['all', 'general', 'practice', 'culture', 'grammar'].map((cat) => (
              <button
                key={cat}
                onClick={() => setCategoryFilter(cat)}
                className={`px-4 py-2.5 rounded-xl font-medium text-sm capitalize whitespace-nowrap transition ${categoryFilter === cat ? 'bg-blue-600 text-white' : 'bg-slate-900 border border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'}`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((n) => (
              <div key={n} className="bg-slate-900/50 border border-slate-800/80 rounded-2xl p-6 h-48 animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-20 bg-slate-900/40 border border-slate-800/80 rounded-3xl p-8">
            <Users className="w-12 h-12 text-slate-600 mx-auto mb-4" />
            <h3 className="text-lg font-bold mb-1">No groups found</h3>
            <p className="text-slate-400 text-sm mb-6">Try searching for something else or create a new study group.</p>
            <button
              onClick={() => setShowCreateModal(true)}
              className="px-6 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-medium rounded-xl transition"
            >
              Create Group
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filtered.map((g) => (
              <div key={g.id} className="bg-slate-900 border border-slate-800 rounded-2xl p-6 flex flex-col justify-between hover:border-slate-700 transition shadow-xl">
                <div>
                  <div className="flex items-start justify-between gap-4 mb-3">
                    <span className="px-3 py-1 bg-blue-500/10 text-blue-400 text-xs font-semibold rounded-full capitalize">
                      {g.category}
                    </span>
                    {g.language_code && (
                      <span className="flex items-center gap-1.5 text-slate-400 text-xs bg-slate-800/80 px-2.5 py-1 rounded-full uppercase">
                        <Globe className="w-3.5 h-3.5" />
                        {g.language_code}
                      </span>
                    )}
                  </div>
                  <h3 className="text-lg font-bold mb-2 text-white line-clamp-1">{g.name}</h3>
                  <p className="text-slate-400 text-sm mb-6 line-clamp-2">
                    {g.description || 'No description provided.'}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-4 border-t border-slate-800/80">
                  <Link
                    href={`/groups/${g.id}`}
                    className="text-blue-400 hover:text-blue-300 text-sm font-semibold transition"
                  >
                    Open Group &rarr;
                  </Link>
                  <button
                    onClick={() => handleJoin(g.id, Boolean(g.is_member))}
                    className={`px-4 py-1.5 rounded-xl text-xs font-semibold transition ${g.is_member ? 'bg-slate-800 hover:bg-slate-700 text-slate-300' : 'bg-blue-600 hover:bg-blue-500 text-white'}`}
                  >
                    {g.is_member ? 'Joined' : 'Join'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-md w-full p-6 shadow-2xl">
            <h3 className="text-xl font-bold mb-4">Create Study Group</h3>
            <form onSubmit={handleCreateGroup} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-400 mb-1">Group Name</label>
                <input
                  type="text"
                  placeholder="e.g. Spanish Conversational Practice"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-white placeholder-slate-600 focus:outline-none focus:border-blue-500 transition text-sm"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-slate-400 mb-1">Description</label>
                <textarea
                  placeholder="What is this group about? What are your learning goals?"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  rows={3}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-white placeholder-slate-600 focus:outline-none focus:border-blue-500 transition text-sm resize-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-400 mb-1">Language</label>
                  <select
                    value={newLang}
                    onChange={(e) => setNewLang(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-blue-500 transition text-sm"
                  >
                    {SUPPORTED_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>{l.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-400 mb-1">Category</label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-blue-500 transition text-sm capitalize"
                  >
                    {['general', 'practice', 'culture', 'grammar'].map((cat) => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium rounded-xl text-sm transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-medium rounded-xl text-sm transition shadow-lg shadow-blue-600/20 disabled:opacity-50"
                >
                  {creating ? 'Creating...' : 'Create Group'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
