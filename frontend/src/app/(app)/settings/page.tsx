'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import {
  Coins,
  Database,
  Download,
  Info,
  LogOut,
  ShieldCheck,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import { api, ApiError, setToken } from '@/lib/api';
import { useApiQuery, useInvalidatingMutation } from '@/lib/hooks';
import { CURRENCIES, CURRENCY_SYMBOLS, type Currency } from '@/lib/format';
import { cn } from '@/lib/utils';
import { PageHeader } from '@/components/layout/page-header';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Field, Input, Select } from '@/components/ui/input';
import { PageSkeleton } from '@/components/ui/skeleton';

interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: 'ADMIN' | 'MEMBER';
  phone?: string | null;
  dateOfBirth?: string | null;
  currentAge?: number | null;
  retirementAge?: number | null;
  monthlySalary?: number | null;
  salaryCurrency?: Currency | null;
  annualBonus?: number | null;
  incrementMonth?: number | null;
  monthlyExpenses?: number | null;
  riskProfile?: string | null;
  emergencyFundTarget?: number | null;
  familyId?: string | null;
}

interface ReminderPrefs {
  emailAlerts: boolean;
  pushAlerts: boolean;
  sipReminders: boolean;
  renewalReminders: boolean;
  taxReminders: boolean;
}

interface UserSettings {
  currency?: string;
  language?: string;
  theme?: string;
  reminders?: Partial<ReminderPrefs>;
  twoFactor?: { enabled?: boolean };
  [key: string]: unknown;
}

interface FxRate {
  code: Currency;
  toInr: number;
}

interface FamilyMember {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string | null;
}

interface Family {
  id: string;
  name: string;
  members: FamilyMember[];
}

interface ProfileForm {
  name: string;
  phone: string;
  dateOfBirth: string;
  currentAge: string;
  retirementAge: string;
  monthlySalary: string;
  salaryCurrency: Currency;
  annualBonus: string;
  incrementMonth: string;
  monthlyExpenses: string;
  riskProfile: string;
  emergencyFundTarget: string;
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const RISK_PROFILES = ['CONSERVATIVE', 'MODERATE', 'AGGRESSIVE'];

const DEFAULT_REMINDERS: ReminderPrefs = {
  emailAlerts: true,
  pushAlerts: true,
  sipReminders: true,
  renewalReminders: true,
  taxReminders: true,
};

const REMINDER_LABELS: Record<keyof ReminderPrefs, string> = {
  emailAlerts: 'Email alerts',
  pushAlerts: 'Push alerts',
  sipReminders: 'SIP due reminders',
  renewalReminders: 'Insurance renewal reminders',
  taxReminders: 'Advance tax reminders',
};

function toProfileForm(me: UserProfile): ProfileForm {
  return {
    name: me.name ?? '',
    phone: me.phone ?? '',
    dateOfBirth: me.dateOfBirth ? me.dateOfBirth.slice(0, 10) : '',
    currentAge: me.currentAge != null ? String(me.currentAge) : '',
    retirementAge: me.retirementAge != null ? String(me.retirementAge) : '',
    monthlySalary: me.monthlySalary != null ? String(me.monthlySalary) : '',
    salaryCurrency: me.salaryCurrency ?? 'INR',
    annualBonus: me.annualBonus != null ? String(me.annualBonus) : '',
    incrementMonth: me.incrementMonth != null ? String(me.incrementMonth) : '4',
    monthlyExpenses: me.monthlyExpenses != null ? String(me.monthlyExpenses) : '',
    riskProfile: me.riskProfile ?? 'MODERATE',
    emergencyFundTarget: me.emergencyFundTarget != null ? String(me.emergencyFundTarget) : '',
  };
}

function num(value: string): number | undefined {
  return value === '' ? undefined : Number(value);
}

function Toggle({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200',
        checked ? 'bg-primary' : 'bg-foreground/15',
        disabled && 'opacity-50',
      )}
    >
      <span
        className={cn(
          'absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform duration-200',
          checked && 'translate-x-5',
        )}
      />
    </button>
  );
}

export default function SettingsPage() {
  const router = useRouter();
  const { setTheme } = useTheme();

  const { data: me, isLoading } = useApiQuery<UserProfile>(['users', 'me'], '/users/me');
  const { data: settings } = useApiQuery<UserSettings>(['users', 'me', 'settings'], '/users/me/settings');
  const familyQuery = useApiQuery<Family | null>(['family'], '/family');

  // ---- Profile ----
  const [profile, setProfile] = useState<ProfileForm | null>(null);
  useEffect(() => {
    if (me) setProfile(toProfileForm(me));
  }, [me]);

  const saveProfile = useInvalidatingMutation(
    (form: ProfileForm) =>
      api.patch('/users/me', {
        name: form.name,
        phone: form.phone || undefined,
        dateOfBirth: form.dateOfBirth ? new Date(form.dateOfBirth).toISOString() : undefined,
        currentAge: num(form.currentAge),
        retirementAge: num(form.retirementAge),
        monthlySalary: num(form.monthlySalary),
        salaryCurrency: form.salaryCurrency,
        annualBonus: num(form.annualBonus),
        incrementMonth: num(form.incrementMonth),
        monthlyExpenses: num(form.monthlyExpenses),
        riskProfile: form.riskProfile,
        emergencyFundTarget: num(form.emergencyFundTarget),
      }),
    [['users', 'me'], ['auth', 'me'], ['dashboard']],
  );

  // ---- Currency & FX rates ----
  const { data: fxRates } = useApiQuery<FxRate[]>(['fx'], '/fx');
  const [fxEdits, setFxEdits] = useState<Record<string, string>>({});
  useEffect(() => {
    if (fxRates) {
      setFxEdits(Object.fromEntries(fxRates.filter((r) => r.code !== 'INR').map((r) => [r.code, String(r.toInr)])));
    }
  }, [fxRates]);

  const saveFx = useInvalidatingMutation(
    ({ code, toInr }: { code: Currency; toInr: number }) => api.patch(`/fx/${code}`, { toInr }),
    [['fx'], ['banks'], ['dashboard']],
  );

  // ---- Preferences ----
  const [prefs, setPrefs] = useState<{ currency: string; language: string; theme: string; reminders: ReminderPrefs } | null>(null);
  useEffect(() => {
    if (settings) {
      setPrefs({
        currency: settings.currency ?? 'INR',
        language: settings.language ?? 'en',
        theme: settings.theme ?? 'system',
        reminders: { ...DEFAULT_REMINDERS, ...(settings.reminders ?? {}) },
      });
    }
  }, [settings]);

  const savePrefs = useInvalidatingMutation(
    (p: NonNullable<typeof prefs>) =>
      api.patch('/users/me/settings', {
        currency: p.currency,
        language: p.language,
        theme: p.theme,
        reminders: p.reminders,
      }),
    [['users', 'me', 'settings']],
  );

  // ---- Security (2FA stored in settings JSON) ----
  const twoFactorEnabled = settings?.twoFactor?.enabled ?? false;
  const saveTwoFactor = useInvalidatingMutation(
    (enabled: boolean) => api.patch('/users/me/settings', { twoFactor: { enabled } }),
    [['users', 'me', 'settings']],
  );

  // ---- Family ----
  const family = familyQuery.data ?? null;
  const noFamily =
    !family && (!familyQuery.isError || (familyQuery.error instanceof ApiError && familyQuery.error.status === 404));
  const [familyName, setFamilyName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');

  const createFamily = useInvalidatingMutation(
    (name: string) => api.post('/family', { name }),
    [['family'], ['auth', 'me'], ['users', 'me']],
    () => setFamilyName(''),
  );

  const addMember = useInvalidatingMutation(
    (email: string) => api.post('/family/members', { email }),
    [['family']],
    () => setMemberEmail(''),
  );

  const signOut = () => {
    setToken(null);
    router.push('/login');
  };

  if (isLoading || !profile) return <PageSkeleton />;

  return (
    <div>
      <PageHeader title="Settings" subtitle="Profile, preferences, family and security" />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* Profile */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Profile</CardTitle>
              <CardDescription>Personal and income details used across projections</CardDescription>
            </div>
          </CardHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveProfile.mutate(profile);
            }}
            className="space-y-3"
          >
            <div className="grid grid-cols-2 gap-3">
              <Field label="Full name">
                <Input value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} required />
              </Field>
              <Field label="Phone">
                <Input value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} placeholder="+91…" />
              </Field>
              <Field label="Date of birth">
                <Input type="date" value={profile.dateOfBirth} onChange={(e) => setProfile({ ...profile, dateOfBirth: e.target.value })} />
              </Field>
              <Field label="Current age">
                <Input type="number" min={18} max={100} value={profile.currentAge} onChange={(e) => setProfile({ ...profile, currentAge: e.target.value })} />
              </Field>
              <Field label="Retirement age">
                <Input type="number" min={30} max={80} value={profile.retirementAge} onChange={(e) => setProfile({ ...profile, retirementAge: e.target.value })} />
              </Field>
              <Field label="Risk profile">
                <Select value={profile.riskProfile} onChange={(e) => setProfile({ ...profile, riskProfile: e.target.value })}>
                  {RISK_PROFILES.map((r) => (
                    <option key={r} value={r}>
                      {r.charAt(0) + r.slice(1).toLowerCase()}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Monthly salary">
                <Input type="number" min={0} value={profile.monthlySalary} onChange={(e) => setProfile({ ...profile, monthlySalary: e.target.value })} />
              </Field>
              <Field label="Salary currency">
                <Select
                  value={profile.salaryCurrency}
                  onChange={(e) => setProfile({ ...profile, salaryCurrency: e.target.value as Currency })}
                >
                  {CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c} ({CURRENCY_SYMBOLS[c]})
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Annual bonus (₹)">
                <Input type="number" min={0} value={profile.annualBonus} onChange={(e) => setProfile({ ...profile, annualBonus: e.target.value })} />
              </Field>
              <Field label="Increment month">
                <Select value={profile.incrementMonth} onChange={(e) => setProfile({ ...profile, incrementMonth: e.target.value })}>
                  {MONTHS.map((m, i) => (
                    <option key={m} value={i + 1}>
                      {m}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Monthly expenses (₹)">
                <Input type="number" min={0} value={profile.monthlyExpenses} onChange={(e) => setProfile({ ...profile, monthlyExpenses: e.target.value })} />
              </Field>
              <Field label="Emergency fund target (₹)" className="col-span-2">
                <Input
                  type="number"
                  min={0}
                  value={profile.emergencyFundTarget}
                  onChange={(e) => setProfile({ ...profile, emergencyFundTarget: e.target.value })}
                />
              </Field>
            </div>
            <p className="text-xs text-muted-ink">
              Your salary is converted to ₹ at the configured FX rate for dashboards and planning.
            </p>
            {saveProfile.isError && <p className="text-xs text-status-critical">{(saveProfile.error as Error).message}</p>}
            {saveProfile.isSuccess && !saveProfile.isPending && <p className="text-xs text-[var(--delta-up)]">Profile saved.</p>}
            <div className="flex justify-end">
              <Button type="submit" disabled={saveProfile.isPending}>
                {saveProfile.isPending ? 'Saving…' : 'Save profile'}
              </Button>
            </div>
          </form>
        </Card>

        <div className="flex flex-col gap-4">
          {/* Preferences */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Preferences</CardTitle>
                <CardDescription>Display and reminder preferences</CardDescription>
              </div>
            </CardHeader>
            {prefs ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  savePrefs.mutate(prefs);
                }}
                className="space-y-3"
              >
                <div className="grid grid-cols-3 gap-3">
                  <Field label="Currency">
                    <Select value={prefs.currency} onChange={(e) => setPrefs({ ...prefs, currency: e.target.value })}>
                      <option value="INR">INR (₹)</option>
                      <option value="USD">USD ($)</option>
                    </Select>
                  </Field>
                  <Field label="Language">
                    <Select value={prefs.language} onChange={(e) => setPrefs({ ...prefs, language: e.target.value })}>
                      <option value="en">English</option>
                      <option value="hi">Hindi</option>
                    </Select>
                  </Field>
                  <Field label="Theme">
                    <Select
                      value={prefs.theme}
                      onChange={(e) => {
                        setPrefs({ ...prefs, theme: e.target.value });
                        setTheme(e.target.value);
                      }}
                    >
                      <option value="system">System</option>
                      <option value="light">Light</option>
                      <option value="dark">Dark</option>
                    </Select>
                  </Field>
                </div>
                <p className="text-xs text-muted-ink">Currency is a display preference — amounts are stored in INR.</p>
                <div className="space-y-2 pt-1">
                  {(Object.keys(REMINDER_LABELS) as Array<keyof ReminderPrefs>).map((key) => (
                    <label key={key} className="flex items-center gap-2 text-xs font-medium text-secondary-ink">
                      <input
                        type="checkbox"
                        checked={prefs.reminders[key]}
                        onChange={(e) => setPrefs({ ...prefs, reminders: { ...prefs.reminders, [key]: e.target.checked } })}
                      />
                      {REMINDER_LABELS[key]}
                    </label>
                  ))}
                </div>
                {savePrefs.isError && <p className="text-xs text-status-critical">{(savePrefs.error as Error).message}</p>}
                {savePrefs.isSuccess && !savePrefs.isPending && <p className="text-xs text-[var(--delta-up)]">Preferences saved.</p>}
                <div className="flex justify-end">
                  <Button type="submit" variant="secondary" disabled={savePrefs.isPending}>
                    {savePrefs.isPending ? 'Saving…' : 'Save preferences'}
                  </Button>
                </div>
              </form>
            ) : (
              <p className="text-xs text-muted-ink">Loading preferences…</p>
            )}
          </Card>

          {/* Family */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-1.5">
                  <Users size={14} className="text-muted-ink" /> Family
                </CardTitle>
                <CardDescription>Share dashboards and reports with your family</CardDescription>
              </div>
            </CardHeader>
            {family ? (
              <div className="space-y-3">
                <p className="text-sm font-medium">
                  {family.name} <Badge className="ml-1">{family.members.length} members</Badge>
                </p>
                <div className="space-y-2">
                  {family.members.map((m) => (
                    <div key={m.id} className="flex items-center gap-3">
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                        {m.name
                          .split(' ')
                          .map((p) => p.charAt(0))
                          .slice(0, 2)
                          .join('')
                          .toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          {m.name}
                          {m.id === me?.id && (
                            <Badge variant="primary" className="ml-2">
                              You
                            </Badge>
                          )}
                        </p>
                        <p className="truncate text-xs text-muted-ink">{m.email}</p>
                      </div>
                    </div>
                  ))}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (memberEmail) addMember.mutate(memberEmail);
                  }}
                  className="flex gap-2 pt-1"
                >
                  <Input
                    type="email"
                    value={memberEmail}
                    onChange={(e) => setMemberEmail(e.target.value)}
                    placeholder="member@email.com"
                    required
                    aria-label="Member email"
                  />
                  <Button type="submit" variant="secondary" disabled={addMember.isPending}>
                    <UserPlus size={14} /> Add
                  </Button>
                </form>
                {addMember.isError && (
                  <p className="text-xs text-status-critical">
                    {(addMember.error as Error).message}. The person must already have a WealthPilot account with this email.
                  </p>
                )}
              </div>
            ) : noFamily ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (familyName) createFamily.mutate(familyName);
                }}
                className="space-y-3"
              >
                <p className="text-xs text-muted-ink">
                  You are not part of a family yet. Create one to combine finances, unlock family scope and the family report.
                </p>
                <div className="flex gap-2">
                  <Input
                    value={familyName}
                    onChange={(e) => setFamilyName(e.target.value)}
                    placeholder="The Sharma family"
                    required
                    aria-label="Family name"
                  />
                  <Button type="submit" disabled={createFamily.isPending}>
                    {createFamily.isPending ? 'Creating…' : 'Create family'}
                  </Button>
                </div>
                {createFamily.isError && <p className="text-xs text-status-critical">{(createFamily.error as Error).message}</p>}
              </form>
            ) : (
              <p className="text-xs text-status-critical">Could not load family: {(familyQuery.error as Error)?.message}</p>
            )}
          </Card>
        </div>

        {/* Currency & FX rates */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-1.5">
                <Coins size={14} className="text-muted-ink" /> Currency &amp; FX rates
              </CardTitle>
              <CardDescription>Rates used to convert foreign-currency amounts to ₹</CardDescription>
            </div>
          </CardHeader>
          <div className="space-y-3">
            {fxRates ? (
              fxRates
                .filter((rate) => rate.code !== 'INR')
                .map((rate) => (
                  <div key={rate.code} className="flex items-center gap-3">
                    <Badge variant="outline" className="w-20 justify-center">
                      {CURRENCY_SYMBOLS[rate.code]} {rate.code}
                    </Badge>
                    <span className="shrink-0 text-xs text-muted-ink">1 {rate.code} = ₹</span>
                    <Input
                      type="number"
                      step="0.01"
                      min={0}
                      value={fxEdits[rate.code] ?? ''}
                      onChange={(e) => setFxEdits({ ...fxEdits, [rate.code]: e.target.value })}
                      aria-label={`${rate.code} to INR rate`}
                      className="max-w-32"
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={saveFx.isPending || fxEdits[rate.code] === '' || fxEdits[rate.code] == null}
                      onClick={() => saveFx.mutate({ code: rate.code, toInr: Number(fxEdits[rate.code]) })}
                    >
                      Save
                    </Button>
                  </div>
                ))
            ) : (
              <p className="text-xs text-muted-ink">Loading FX rates…</p>
            )}
            {saveFx.isError && <p className="text-xs text-status-critical">{(saveFx.error as Error).message}</p>}
            {saveFx.isSuccess && !saveFx.isPending && <p className="text-xs text-[var(--delta-up)]">Rate saved.</p>}
            <p className="text-xs text-muted-ink">
              ₹ INR is the reporting currency — all dashboards and reports convert at these rates.
            </p>
          </div>
        </Card>

        {/* Security */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-1.5">
                <ShieldCheck size={14} className="text-muted-ink" /> Security
              </CardTitle>
              <CardDescription>Two-factor authentication and session</CardDescription>
            </div>
          </CardHeader>
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium">Two-factor authentication</p>
                <p className="flex items-center gap-1 text-xs text-muted-ink">
                  <Info size={12} /> Coming soon: authenticator app support. Your preference is saved now.
                </p>
              </div>
              <Toggle
                checked={twoFactorEnabled}
                disabled={saveTwoFactor.isPending}
                onChange={(enabled) => saveTwoFactor.mutate(enabled)}
                label="Toggle two-factor authentication"
              />
            </div>
            {saveTwoFactor.isError && <p className="text-xs text-status-critical">{(saveTwoFactor.error as Error).message}</p>}
            <div className="flex items-center justify-between gap-3 border-t border-hairline pt-4">
              <div>
                <p className="text-sm font-medium">Signed in as</p>
                <p className="text-xs text-muted-ink">{me?.email}</p>
              </div>
              <Button variant="destructive" size="sm" onClick={signOut}>
                <LogOut size={14} /> Sign out
              </Button>
            </div>
          </div>
        </Card>

        {/* Data */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-1.5">
                <Database size={14} className="text-muted-ink" /> Data
              </CardTitle>
              <CardDescription>Export and import your financial data</CardDescription>
            </div>
          </CardHeader>
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium">Export as PDF</p>
                <p className="text-xs text-muted-ink">Download any of the ten PDF reports from the Reports page.</p>
              </div>
              <Link href="/reports">
                <Button variant="secondary" size="sm">
                  <Download size={14} /> Go to Reports
                </Button>
              </Link>
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-hairline pt-4">
              <div>
                <p className="text-sm font-medium">Import data</p>
                <p className="flex items-center gap-1 text-xs text-muted-ink">
                  <Upload size={12} /> Bulk import from bank statements is on the roadmap. For now, add records from each section.
                </p>
              </div>
            </div>
            {me?.role === 'ADMIN' && (
              <p className="border-t border-hairline pt-4 text-xs text-muted-ink">
                Looking for the full JSON backup? It lives in the Admin area.
              </p>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
