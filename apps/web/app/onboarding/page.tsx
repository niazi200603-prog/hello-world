'use client';

import { useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { uploadMediaToExternalStorage } from '@/lib/mediaUpload';
import HelloWorldLogo from '@/components/HelloWorldLogo';

const COUNTRIES = ['United States', 'Canada', 'United Kingdom', 'Australia', 'India', 'Germany', 'France', 'Spain', 'Japan', 'Brazil', 'Mexico', 'Other'];
const LANGUAGES = ['English', 'Spanish', 'French', 'German', 'Japanese', 'Korean', 'Chinese', 'Italian', 'Portuguese', 'Arabic', 'Hindi', 'Other'];
const PROFICIENCY_LABELS = ['Beginner', 'Elementary', 'Intermediate', 'Advanced', 'Proficient'];

export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [country, setCountry] = useState('');
  const [nativeLanguage, setNativeLanguage] = useState('');
  const [learningLanguage, setLearningLanguage] = useState('');
  const [proficiency, setProficiency] = useState(1);
  const [name, setName] = useState('');
  const [birthday, setBirthday] = useState('');
  const [gender, setGender] = useState<'male' | 'female' | ''>('');
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  // Shared cookie-backed client (see lib/supabase.ts) so the session set by
  // /auth/callback is visible here — a separate supabase-js client would use
  // localStorage and never see the server-established session.
  const supabaseBrowser = () => supabase;

  const handlePhoto = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please upload an image file.');
      return;
    }
    setError('');
    setUploading(true);
    try {
      const url = await uploadMediaToExternalStorage(file, 'onboarding-profiles');
      setPhotoUrl(url);
    } catch {
      setPhotoUrl(URL.createObjectURL(file));
    } finally {
      setUploading(false);
    }
  }, []);

  const saveProfile = useCallback(
    async (payload: Record<string, unknown>) => {
      const sb = supabaseBrowser();
      if (!sb) throw new Error('Supabase is not configured.');
      const { data: { user } } = await sb.auth.getUser();
      if (!user) throw new Error('Not signed in');
      let attempt: Record<string, unknown> = { id: user.id, ...payload };
      for (let i = 0; i < 10; i++) {
        const { error: err } = await sb.from('profiles').upsert(attempt, { onConflict: 'id' });
        if (!err) return;
        const m = String(err.message ?? '').match(/column "([^"]+)"/);
        if (!m) throw err;
        const { [m[1]]: _removed, ...rest } = attempt;
        attempt = rest;
      }
      throw new Error('Unable to save profile');
    },
    []
  );

  const finish = async () => {
    setError('');
    try {
      const payload: Record<string, unknown> = {
        country,
        native_language: nativeLanguage,
        learning_language: learningLanguage,
        proficiency_level: proficiency,
        full_name: name,
        date_of_birth: birthday,
        gender,
        onboarding_completed: true,
      };
      if (photoUrl) {
        payload.profile_photo_url = photoUrl;
        payload.photo_url = photoUrl;
        payload.avatar_url = photoUrl;
      }
      await saveProfile(payload);
      router.refresh();
      router.push('/dashboard');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Failed to complete onboarding.';
      setError(msg);
    }
  };

  return (
    <div className="max-w-md mx-auto py-10 px-4">
      <div className="flex items-center gap-3 mb-2">
        <HelloWorldLogo size={44} />
        <h1 className="text-2xl font-bold">Welcome to Helloworld</h1>
      </div>
      <p className="text-muted-foreground mb-6">Step {step} of 4</p>
      {error && (
        <div className="mb-4 p-3 rounded bg-red-100 text-red-700 text-sm border border-red-200">
          {error}
        </div>
      )}

      {step === 1 && (
        <section>
          <h2 className="text-lg font-semibold mb-4">Country &amp; native language</h2>
          <div className="mb-4">
            <label className="block text-sm mb-1">Country / region</label>
            <select
              className="w-full p-2 border rounded"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
            >
              <option value="">Select country / region</option>
              {COUNTRIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="mb-6">
            <label className="block text-sm mb-1">Native language</label>
            <select
              className="w-full p-2 border rounded"
              value={nativeLanguage}
              onChange={(e) => setNativeLanguage(e.target.value)}
            >
              <option value="">Select native language</option>
              {LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          <button
            onClick={() => setStep(2)}
            disabled={!country || !nativeLanguage}
            className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
          >
            Next
          </button>
        </section>
      )}

      {step === 2 && (
        <section>
          <h2 className="text-lg font-semibold mb-4">Learning language &amp; level</h2>
          <div className="mb-4">
            <label className="block text-sm mb-1">Language you want to learn</label>
            <select
              className="w-full p-2 border rounded"
              value={learningLanguage}
              onChange={(e) => setLearningLanguage(e.target.value)}
            >
              <option value="">Select language</option>
              {LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          <div className="mb-2">
            <label className="block text-sm mb-1">Proficiency level</label>
            <div className="flex gap-1 mb-3">
              {[1, 2, 3, 4, 5].map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setProficiency(lvl)}
                  aria-label={`Level ${lvl}: ${PROFICIENCY_LABELS[lvl - 1]}`}
                  className={`flex-1 py-2 rounded-full border text-sm font-medium ${proficiency >= lvl ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-blue-600 border-blue-300'}`}
                >
                  {lvl}
                </button>
              ))}
            </div>
            <div className="flex justify-between text-xs text-blue-600 mb-6">
              {PROFICIENCY_LABELS.map((lab) => (
                <span key={lab}>{lab}</span>
              ))}
            </div>
            <p className="text-sm mb-6">
              Selected: <strong>{PROFICIENCY_LABELS[proficiency - 1]}</strong>
            </p>
          </div>
          <div className="flex justify-between">
            <button onClick={() => setStep(1)} className="text-blue-600 hover:underline text-sm">
              Back
            </button>
            <button
              onClick={() => setStep(3)}
              disabled={!learningLanguage}
              className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </section>
      )}

      {step === 3 && (
        <section>
          <h2 className="text-lg font-semibold mb-4">Your details</h2>
          <div className="mb-4">
            <label className="block text-sm mb-1">Full name</label>
            <input
              className="w-full p-2 border rounded"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Alex Rivera"
            />
          </div>
          <div className="mb-4">
            <label className="block text-sm mb-1">Birthday</label>
            <input
              type="date"
              className="w-full p-2 border rounded"
              value={birthday}
              onChange={(e) => setBirthday(e.target.value)}
            />
          </div>
          <div className="mb-6">
            <label className="block text-sm mb-1">Gender</label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setGender('male')}
                className={`flex-1 py-2 border rounded ${gender === 'male' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-blue-600 border-blue-300'}`}
              >
                Male
              </button>
              <button
                type="button"
                onClick={() => setGender('female')}
                className={`flex-1 py-2 border rounded ${gender === 'female' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-blue-600 border-blue-300'}`}
              >
                Female
              </button>
            </div>
          </div>
          <div className="flex justify-between">
            <button onClick={() => setStep(2)} className="text-blue-600 hover:underline text-sm">
              Back
            </button>
            <button
              onClick={() => setStep(4)}
              disabled={!name || !birthday || !gender}
              className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </section>
      )}

      {step === 4 && (
        <section>
          <h2 className="text-lg font-semibold mb-4">Profile photo</h2>
          <p className="text-sm mb-4">Add a photo so others can recognize you (optional).</p>
          <input
            type="file"
            accept="image/*"
            onChange={handlePhoto}
            className="mb-4 block w-full text-sm text-blue-600 file:mr-4 file:py-2 file:px-4 file:rounded file:border-0 file:text-sm file:font-semibold file:bg-blue-100 file:text-blue-700 hover:file:bg-blue-200"
          />
          {uploading && <p className="mb-4 text-sm">Uploading...</p>}
          {photoUrl && (
            <div className="mb-6">
              <img
                src={photoUrl}
                alt="Profile preview"
                className="w-32 h-32 rounded-full object-cover border mb-2"
              />
              <p className="text-xs text-muted-foreground">Photo ready</p>
            </div>
          )}
          <div className="flex justify-between items-center">
            <button onClick={() => setStep(3)} className="text-blue-600 hover:underline text-sm">
              Back
            </button>
            <button
              onClick={finish}
              disabled={uploading}
              className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
            >
              Start learning
            </button>
          </div>
        </section>
      )}
    </div>
  );
}



