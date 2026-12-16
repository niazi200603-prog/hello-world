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

  const filtered = groups.filter((g) => {
    const matchesSearch =
      g.name.toLowerCase().includes(search.toLowerCase()) ||
      (g.description && g.description.toLowerCase().includes(search.toLowerCase()));
    const matchesCat = categoryFilter === 'all' || g.category === categoryFilter;
    return matchesSearch && matchesCat;
  });

      notify(err?.message || 'Failed to load groups', true);
    } finally {
      setLoading(false);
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
