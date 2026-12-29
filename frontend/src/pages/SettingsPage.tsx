import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Blocks,
  Calendar,
  Check,
  Copy,
  Download,
  KeyRound,
  Lock,
  RefreshCw,
  Send,
  Server,
  ShieldCheck,
  Upload,
} from "lucide-react";
import {
  api,
  type AdminSettings,
  type AdminSettingsBackupPreview,
  type AdminSettingsImportResult,
  type BandImportResult,
  type BandModuleInfo,
} from "../api/client";
import { useApp } from "../context/AppContext";
import { MODULE_BY_KEY, type ModuleKey } from "../modules/registry";

export const SettingsPage: React.FC = () => {
  const { activeBand, user, refreshSession } = useApp();
  const [copiedIcal, setCopiedIcal] = useState(false);
  const [exporting, setExporting] = useState(false);

  // Band Optional Modules state
  const [bandModules, setBandModules] = useState<BandModuleInfo[]>([]);
  const [togglingModule, setTogglingModule] = useState<string | null>(null);
  const [moduleMsg, setModuleMsg] = useState<string | null>(null);
  const [moduleErr, setModuleErr] = useState<string | null>(null);

  // Band JSON Import state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importRaw, setImportRaw] = useState<Record<string, any> | null>(null);
  const [importFileName, setImportFileName] = useState<string>("");
  const [importMode, setImportMode] = useState<"merge" | "replace">("merge");
  const [updateBandProfile, setUpdateBandProfile] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<BandImportResult | null>(
    null,
  );
  const [importErr, setImportErr] = useState<string | null>(null);

  // Instance Admin BYOK Settings state
  const [adminCfg, setAdminCfg] = useState<AdminSettings | null>(null);
  const [publicSignup, setPublicSignup] = useState(false);
  const [googleKey, setGoogleKey] = useState("");
  const [smtpHost, setSmtpHost] = useState("");
  const [smtpPort, setSmtpPort] = useState("587");
  const [smtpUser, setSmtpUser] = useState("");
  const [smtpPass, setSmtpPass] = useState("");
  const [smtpFrom, setSmtpFrom] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Instance Admin Settings Backup & Restore state
  const adminBackupFileRef = useRef<HTMLInputElement | null>(null);
  const [adminExportIncludeSecrets, setAdminExportIncludeSecrets] =
    useState(true);
  const [adminExportPassphrase, setAdminExportPassphrase] = useState("");
  const [adminExporting, setAdminExporting] = useState(false);
  const [adminImportRaw, setAdminImportRaw] = useState<Record<
    string,
    any
  > | null>(null);
  const [adminImportFileName, setAdminImportFileName] = useState("");
  const [adminImportPassphrase, setAdminImportPassphrase] = useState("");
  const [adminPreserveSecrets, setAdminPreserveSecrets] = useState(true);
  const [adminPreview, setAdminPreview] =
    useState<AdminSettingsBackupPreview | null>(null);
  const [adminPreviewing, setAdminPreviewing] = useState(false);
  const [adminImporting, setAdminImporting] = useState(false);
  const [adminBackupMsg, setAdminBackupMsg] = useState<string | null>(null);
  const [adminBackupErr, setAdminBackupErr] = useState<string | null>(null);
  const [adminImportResult, setAdminImportResult] =
    useState<AdminSettingsImportResult | null>(null);

  useEffect(() => {
    if (!activeBand?.id) return;
    let cancelled = false;
    api
      .listBandModules(activeBand.id)
      .then((mods) => {
        if (!cancelled) setBandModules(mods);
      })
      .catch(() => {
        // Ignore if modules list cannot be fetched
      });
    return () => {
      cancelled = true;
    };
  }, [activeBand?.id]);

  useEffect(() => {
    if (user?.is_instance_admin) {
      api.getAdminSettings().then((cfg) => {
        setAdminCfg(cfg);
        setPublicSignup(cfg.allow_public_signup);
        setSmtpHost(cfg.smtp_host || "");
        setSmtpPort(cfg.smtp_port ? String(cfg.smtp_port) : "587");
        setSmtpUser(cfg.smtp_user || "");
        setSmtpFrom(cfg.smtp_from || "");
      });
    }
  }, [user?.is_instance_admin]);

  if (!activeBand) return null;

  const icalUrl = `${window.location.origin}/api/v1/ical/${activeBand.id}/${activeBand.ical_token}.ics`;

  const copyIcal = () => {
    navigator.clipboard.writeText(icalUrl);
    setCopiedIcal(true);
    setTimeout(() => setCopiedIcal(false), 2000);
  };

  const handleRotateIcal = async () => {
    if (
      !confirm(
        "Rotate the iCal feed URL? Existing calendar subscriptions will stop updating until re-added.",
      )
    )
      return;
    await api.rotateIcalToken(activeBand.id);
    await refreshSession();
  };

  const handleToggleModule = async (mod: BandModuleInfo) => {
    if (!mod.available) return;
    setTogglingModule(mod.key);
    setModuleMsg(null);
    setModuleErr(null);
    try {
      const nextEnabled = !mod.enabled;
      const updatedBand = await api.updateBandModules(activeBand.id, {
        [mod.key]: nextEnabled,
      });
      setBandModules((prev) =>
        prev.map((m) =>
          m.key === mod.key
            ? { ...m, enabled: Boolean(updatedBand.enabled_modules?.[m.key]) }
            : m,
        ),
      );
      await refreshSession();
      setModuleMsg(
        `${mod.name} ${nextEnabled ? "enabled" : "disabled"} for ${activeBand.name}.`,
      );
    } catch (e: any) {
      setModuleErr(e.message || "Failed to update module setting.");
    } finally {
      setTogglingModule(null);
    }
  };

  const handleExportJson = async () => {
    setExporting(true);
    try {
      const data = await api.exportBandBackup(activeBand.id);
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${activeBand.slug}-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  };

  const handleSelectImportFile = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    setImportErr(null);
    setImportResult(null);
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (
        typeof parsed !== "object" ||
        parsed === null ||
        Array.isArray(parsed)
      ) {
        throw new Error(
          "Invalid JSON structure: expected a RiotBase backup object.",
        );
      }
      const hasKnownSection = [
        "songs",
        "setlists",
        "venues",
        "events",
        "blackouts",
        "ledger_entries",
        "rolodex_contacts",
        "rolodex_outreach",
      ].some((k) => Array.isArray(parsed[k]));
      if (!hasKnownSection) {
        throw new Error(
          "File does not contain valid RiotBase backup sections (songs, setlists, venues, events, blackouts, ledger_entries, or rolodex data).",
        );
      }
      setImportRaw(parsed);
      setImportFileName(file.name);
    } catch (err: any) {
      setImportRaw(null);
      setImportFileName("");
      setImportErr(err.message || "Failed to parse JSON file.");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleRunImport = async () => {
    if (!importRaw) return;
    if (
      importMode === "replace" &&
      !confirm(
        `Replace ALL existing songs, setlists, events, blackouts, and venue notes for ${activeBand.name}? This cannot be undone.`,
      )
    ) {
      return;
    }

    setImporting(true);
    setImportErr(null);
    setImportResult(null);
    try {
      const res = await api.importBandBackup(activeBand.id, {
        mode: importMode,
        update_band_profile: updateBandProfile,
        data: importRaw,
      });
      setImportResult(res);
      setImportRaw(null);
      setImportFileName("");
      await refreshSession();
    } catch (err: any) {
      setImportErr(err.message || "Import failed.");
    } finally {
      setImporting(false);
    }
  };

  const handleSaveAdminSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    try {
      const updated = await api.updateAdminSettings({
        allow_public_signup: publicSignup,
        ...(googleKey ? { google_places_api_key: googleKey } : {}),
        smtp_host: smtpHost,
        smtp_port: parseInt(smtpPort || "587", 10),
        smtp_user: smtpUser,
        ...(smtpPass ? { smtp_pass: smtpPass } : {}),
        smtp_from: smtpFrom,
      });
      setAdminCfg(updated);
      setGoogleKey("");
      setSmtpPass("");
      await refreshSession();
      setMsg("Instance settings saved.");
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handleTestSmtp = async () => {
    setMsg(null);
    setErr(null);
    try {
      await api.testSmtp();
      setMsg(`Test email sent to ${user?.email}.`);
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handleExportAdminSettings = async () => {
    setAdminBackupMsg(null);
    setAdminBackupErr(null);
    const trimmedPass = adminExportPassphrase.trim();
    if (trimmedPass && trimmedPass.length < 6) {
      setAdminBackupErr(
        "Encryption passphrase must be at least 6 characters (or leave blank for plaintext JSON).",
      );
      return;
    }

    setAdminExporting(true);
    try {
      const data = await api.exportAdminSettingsBackup({
        include_secrets: adminExportIncludeSecrets,
        ...(trimmedPass ? { passphrase: trimmedPass } : {}),
      });
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const suffix = trimmedPass ? ".enc.json" : ".json";
      a.download = `riotbase-instance-settings-${new Date().toISOString().slice(0, 10)}${suffix}`;
      a.click();
      URL.revokeObjectURL(url);
      setAdminExportPassphrase("");
      setAdminBackupMsg(
        trimmedPass
          ? "Encrypted instance settings backup downloaded."
          : adminExportIncludeSecrets
            ? "Instance settings backup downloaded (includes secrets — store securely)."
            : "Redacted instance settings backup downloaded (secrets excluded).",
      );
    } catch (e: any) {
      setAdminBackupErr(e.message || "Failed to export instance settings.");
    } finally {
      setAdminExporting(false);
    }
  };

  const handleSelectAdminBackupFile = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    setAdminBackupErr(null);
    setAdminBackupMsg(null);
    setAdminImportResult(null);
    setAdminPreview(null);
    setAdminImportPassphrase("");

    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (
        typeof parsed !== "object" ||
        parsed === null ||
        Array.isArray(parsed) ||
        parsed.backup_type !== "instance_settings"
      ) {
        throw new Error(
          "This file is not a valid RiotBase Instance Admin Settings backup.",
        );
      }
      setAdminImportRaw(parsed);
      setAdminImportFileName(file.name);

      if (!parsed.encrypted) {
        setAdminPreviewing(true);
        try {
          const preview = await api.previewAdminSettingsBackup({
            data: parsed,
          });
          setAdminPreview(preview);
        } finally {
          setAdminPreviewing(false);
        }
      }
    } catch (err: any) {
      setAdminImportRaw(null);
      setAdminImportFileName("");
      setAdminPreview(null);
      setAdminBackupErr(err.message || "Failed to parse settings backup file.");
    } finally {
      if (adminBackupFileRef.current) adminBackupFileRef.current.value = "";
    }
  };

  const handleDecryptPreviewAdminBackup = async () => {
    if (!adminImportRaw) return;
    setAdminBackupErr(null);
    setAdminPreviewing(true);
    try {
      const preview = await api.previewAdminSettingsBackup({
        data: adminImportRaw,
        passphrase: adminImportPassphrase,
      });
      setAdminPreview(preview);
    } catch (e: any) {
      setAdminPreview(null);
      setAdminBackupErr(e.message || "Failed to decrypt backup.");
    } finally {
      setAdminPreviewing(false);
    }
  };

  const handleRestoreAdminSettings = async () => {
    if (!adminImportRaw) return;
    if (adminImportRaw.encrypted && !adminImportPassphrase.trim()) {
      setAdminBackupErr(
        "Enter the backup passphrase to decrypt and restore this file.",
      );
      return;
    }

    setAdminImporting(true);
    setAdminBackupErr(null);
    setAdminBackupMsg(null);
    try {
      const res = await api.importAdminSettingsBackup({
        data: adminImportRaw,
        ...(adminImportRaw.encrypted
          ? { passphrase: adminImportPassphrase }
          : {}),
        preserve_existing_secrets: adminPreserveSecrets,
      });
      setAdminImportResult(res);
      setAdminCfg(res.settings);
      setPublicSignup(res.settings.allow_public_signup);
      setSmtpHost(res.settings.smtp_host || "");
      setSmtpPort(
        res.settings.smtp_port ? String(res.settings.smtp_port) : "587",
      );
      setSmtpUser(res.settings.smtp_user || "");
      setSmtpFrom(res.settings.smtp_from || "");
      setGoogleKey("");
      setSmtpPass("");
      setAdminImportRaw(null);
      setAdminImportFileName("");
      setAdminImportPassphrase("");
      setAdminPreview(null);
      await refreshSession();
    } catch (e: any) {
      setAdminBackupErr(e.message || "Failed to restore instance settings.");
    } finally {
      setAdminImporting(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-8">
      <div>
        <h1 className="text-2xl font-bold">
          Calendar Sync, Backups & Settings
        </h1>
        <p className="text-sm text-zinc-400">
          Subscribe to {activeBand.name}'s outbound calendar feed, export band
          data, and manage optional server integrations.
        </p>
      </div>

      {/* 1. Outbound iCal Feed */}
      <section className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-base flex items-center gap-2">
            <Calendar className="w-4 h-4 text-amber-400" /> Outbound iCal
            Subscription Feed (.ics)
          </h2>
          {activeBand.my_role === "admin" && (
            <button
              onClick={handleRotateIcal}
              className="text-xs text-zinc-400 hover:text-zinc-200 flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Rotate URL
            </button>
          )}
        </div>
        <p className="text-xs text-zinc-400">
          Add this private URL as a subscribed calendar in Apple Calendar,
          Google Calendar, or Outlook. Confirmed and hold gigs/rehearsals sync
          automatically without cluttering this app with your personal events.
        </p>
        <div className="flex items-center gap-2 p-2.5 bg-zinc-950 border border-zinc-700 rounded-lg">
          <input
            readOnly
            value={icalUrl}
            className="flex-1 bg-transparent text-xs font-mono text-zinc-300"
          />
          <button
            onClick={copyIcal}
            className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 rounded text-xs flex items-center gap-1.5 cursor-pointer"
          >
            {copiedIcal ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {copiedIcal ? "Copied" : "Copy URL"}
          </button>
        </div>
      </section>

      {/* 1b. Optional Band Modules (Band Admins Only) */}
      {activeBand.my_role === "admin" && (
        <section className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="font-bold text-base flex items-center gap-2">
              <Blocks className="w-4 h-4 text-amber-400" /> Optional Band Modules
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Enable or disable optional features for {activeBand.name}.
              Disabling a module hides its navigation and blocks its API
              endpoints without deleting any saved data.
            </p>
          </div>

          {moduleMsg && (
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs rounded-lg">
              {moduleMsg}
            </div>
          )}
          {moduleErr && (
            <div className="p-3 bg-red-500/10 border border-red-500/30 text-red-300 text-xs rounded-lg">
              {moduleErr}
            </div>
          )}

          <div className="divide-y divide-zinc-800 border border-zinc-800 rounded-lg overflow-hidden">
            {bandModules.map((mod) => {
              const regEntry = MODULE_BY_KEY[mod.key as ModuleKey];
              const Icon = regEntry?.icon || Blocks;
              const isBusy = togglingModule === mod.key;
              return (
                <div
                  key={mod.key}
                  className="p-4 bg-zinc-950/60 flex items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="p-2 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400 shrink-0 mt-0.5">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-zinc-100">
                          {mod.name}
                        </span>
                        {!mod.available ? (
                          <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-zinc-800 text-zinc-400 border border-zinc-700">
                            Coming Soon • {mod.planned_version}
                          </span>
                        ) : mod.enabled ? (
                          <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                            Enabled
                          </span>
                        ) : (
                          <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-zinc-800 text-zinc-400">
                            Disabled
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-zinc-400 mt-1">
                        {mod.description}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={mod.enabled}
                    aria-label={`Toggle ${mod.name}`}
                    disabled={!mod.available || isBusy}
                    onClick={() => handleToggleModule(mod)}
                    title={
                      !mod.available
                        ? `Planned for ${mod.planned_version}`
                        : mod.enabled
                          ? `Disable ${mod.name}`
                          : `Enable ${mod.name}`
                    }
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
                      !mod.available
                        ? "bg-zinc-800/70 border-zinc-700 opacity-50 cursor-not-allowed"
                        : mod.enabled
                          ? "bg-amber-500 border-amber-400 cursor-pointer"
                          : "bg-zinc-800 border-zinc-700 hover:border-zinc-600 cursor-pointer"
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                        mod.enabled ? "translate-x-5" : "translate-x-1"
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 2. One-Click JSON Backup Export */}
      <section className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-bold text-base">Export Band Data Backup</h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Download a portable JSON snapshot of all songs, setlists, events,
            blackouts, and private venue notes for {activeBand.name}.
          </p>
        </div>
        <button
          onClick={handleExportJson}
          disabled={exporting}
          className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-100 rounded-lg text-sm flex items-center gap-2 cursor-pointer"
        >
          <Download className="w-4 h-4 text-amber-400" />
          {exporting ? "Exporting..." : "Download JSON Backup"}
        </button>
      </section>

      {/* 2b. Band JSON Backup Import (Band Admins Only) */}
      {activeBand.my_role === "admin" && (
        <section className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-bold text-base">Import Band Data Backup</h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Restore or merge songs, setlists, venues, events, and blackouts
                from a RiotBase JSON export into {activeBand.name}.
              </p>
            </div>
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleSelectImportFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-100 rounded-lg text-sm flex items-center gap-2 cursor-pointer"
              >
                <Upload className="w-4 h-4 text-amber-400" />
                Select JSON File
              </button>
            </div>
          </div>

          {importErr && (
            <div className="p-3 bg-red-500/10 border border-red-500/30 text-red-300 text-xs rounded-lg">
              {importErr}
            </div>
          )}

          {importResult && (
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs rounded-lg space-y-1">
              <div className="font-semibold">
                Import complete (
                {importResult.mode === "merge" ? "Merged" : "Replaced"}):
              </div>
              <div>
                {importResult.counts.songs} songs,{" "}
                {importResult.counts.setlists} setlists,{" "}
                {importResult.counts.venues} venues,{" "}
                {importResult.counts.events} events,{" "}
                {importResult.counts.blackouts} blackouts
                {typeof importResult.counts.ledger_entries === "number" &&
                  `, ${importResult.counts.ledger_entries} ledger entries`}
                {typeof importResult.counts.rolodex_contacts === "number" &&
                  `, ${importResult.counts.rolodex_contacts} rolodex contacts`}
                {typeof importResult.counts.rolodex_outreach === "number" &&
                  `, ${importResult.counts.rolodex_outreach} outreach pitches`}
                {importResult.counts.skipped_blackouts > 0 &&
                  ` (${importResult.counts.skipped_blackouts} blackouts skipped — user not in band)`}
              </div>
            </div>
          )}

          {importRaw && (
            <div className="p-4 bg-zinc-950 border border-zinc-700 rounded-lg space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
                <div>
                  <div className="text-xs font-mono text-amber-400">
                    {importFileName}
                  </div>
                  <div className="text-xs text-zinc-400 mt-0.5">
                    {importRaw.band?.name
                      ? `Source band: ${importRaw.band.name}`
                      : "RiotBase JSON Snapshot"}
                    {importRaw.exported_at_utc &&
                      ` • Exported ${new Date(importRaw.exported_at_utc).toLocaleString()}`}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setImportRaw(null);
                    setImportFileName("");
                  }}
                  className="text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
                >
                  Clear
                </button>
              </div>

              {/* Record Count Preview Pills */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                {[
                  { label: "Songs", count: importRaw.songs?.length ?? 0 },
                  { label: "Setlists", count: importRaw.setlists?.length ?? 0 },
                  { label: "Venues", count: importRaw.venues?.length ?? 0 },
                  { label: "Events", count: importRaw.events?.length ?? 0 },
                  {
                    label: "Blackouts",
                    count: importRaw.blackouts?.length ?? 0,
                  },
                  {
                    label: "Ledger",
                    count: importRaw.ledger_entries?.length ?? 0,
                  },
                  {
                    label: "Contacts",
                    count: importRaw.rolodex_contacts?.length ?? 0,
                  },
                  {
                    label: "Outreach",
                    count: importRaw.rolodex_outreach?.length ?? 0,
                  },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="p-2 bg-zinc-900 border border-zinc-800 rounded-lg"
                  >
                    <div className="text-base font-bold text-zinc-100">
                      {stat.count}
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      {stat.label}
                    </div>
                  </div>
                ))}
              </div>

              {/* Import Mode & Options */}
              <div className="space-y-2.5 text-xs">
                <div className="flex flex-wrap gap-4">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="importMode"
                      checked={importMode === "merge"}
                      onChange={() => setImportMode("merge")}
                      className="accent-amber-500"
                    />
                    <span>
                      <strong className="text-zinc-200">Merge / Upsert</strong>{" "}
                      <span className="text-zinc-400">
                        (Add new & update matching records)
                      </span>
                    </span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="importMode"
                      checked={importMode === "replace"}
                      onChange={() => setImportMode("replace")}
                      className="accent-amber-500"
                    />
                    <span>
                      <strong className="text-zinc-200">Replace All</strong>{" "}
                      <span className="text-zinc-400">
                        (Wipe current band data first)
                      </span>
                    </span>
                  </label>
                </div>

                {importMode === "replace" && (
                  <div className="flex items-center gap-2 text-amber-300 bg-amber-500/10 border border-amber-500/30 px-3 py-2 rounded-lg">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      Replace mode deletes all existing songs, setlists, events,
                      blackouts, and private venue notes for {activeBand.name}{" "}
                      before importing.
                    </span>
                  </div>
                )}

                {importRaw.band && (
                  <label className="flex items-center gap-2 text-zinc-300 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={updateBandProfile}
                      onChange={(e) => setUpdateBandProfile(e.target.checked)}
                      className="accent-amber-500"
                    />
                    Also update band city, state, and default timezone from
                    backup
                  </label>
                )}
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleRunImport}
                  disabled={importing}
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-semibold rounded-lg text-sm cursor-pointer"
                >
                  {importing
                    ? "Importing..."
                    : importMode === "merge"
                      ? "Merge Into Band"
                      : "Replace & Restore Band"}
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* 3. Instance Admin Optional BYOK Settings */}
      {user?.is_instance_admin && adminCfg && (
        <form
          onSubmit={handleSaveAdminSettings}
          className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 space-y-5"
        >
          <div>
            <h2 className="font-bold text-base flex items-center gap-2">
              <Server className="w-4 h-4 text-amber-400" /> Instance Admin
              Settings (Optional BYOK Integrations)
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Everything works out of the box with zero keys. Add Google Places
              or SMTP credentials below only if desired.
            </p>
          </div>

          {msg && (
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs rounded-lg">
              {msg}
            </div>
          )}
          {err && (
            <div className="p-3 bg-red-500/10 border border-red-500/30 text-red-300 text-xs rounded-lg">
              {err}
            </div>
          )}

          <label className="flex items-center gap-2.5 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={publicSignup}
              onChange={(e) => setPublicSignup(e.target.checked)}
              className="accent-amber-500"
            />
            Allow open user registration without an invite link
          </label>

          <div className="border-t border-zinc-800 pt-4 space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Tier 3 Venue Lookup: Google Places API Key
              </label>
              <span className="text-xs font-mono text-zinc-500">
                {adminCfg.has_google_places_key
                  ? "Configured"
                  : "Not set (using Local DB + MusicBrainz/OSM)"}
              </span>
            </div>
            <input
              type="password"
              placeholder={
                adminCfg.has_google_places_key
                  ? "•••••••••••••••• (enter new key to replace)"
                  : "AIza..."
              }
              value={googleKey}
              onChange={(e) => setGoogleKey(e.target.value)}
              className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm font-mono"
            />
          </div>

          <div className="border-t border-zinc-800 pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Optional SMTP Server (Password Resets & Gig/Rehearsal Emails)
              </label>
              {adminCfg.smtp_host && (
                <button
                  type="button"
                  onClick={handleTestSmtp}
                  className="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 rounded text-xs flex items-center gap-1 cursor-pointer"
                >
                  <Send className="w-3 h-3 text-amber-400" /> Send Test Email
                </button>
              )}
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <input
                  placeholder="SMTP Host (e.g. smtp.gmail.com)"
                  value={smtpHost}
                  onChange={(e) => setSmtpHost(e.target.value)}
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm"
                />
              </div>
              <div>
                <input
                  type="number"
                  placeholder="Port (587)"
                  value={smtpPort}
                  onChange={(e) => setSmtpPort(e.target.value)}
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <input
                placeholder="SMTP Username"
                value={smtpUser}
                onChange={(e) => setSmtpUser(e.target.value)}
                className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm"
              />
              <input
                type="password"
                placeholder={
                  adminCfg.has_smtp_pass
                    ? "•••••••• (leave blank to keep)"
                    : "SMTP Password / App Password"
                }
                value={smtpPass}
                onChange={(e) => setSmtpPass(e.target.value)}
                className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm"
              />
            </div>

            <input
              placeholder="From Address (e.g. Band Manager <noreply@yourdomain.com>)"
              value={smtpFrom}
              onChange={(e) => setSmtpFrom(e.target.value)}
              className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold rounded-lg text-sm cursor-pointer"
            >
              Save Instance Settings
            </button>
          </div>
        </form>
      )}

      {/* 4. Instance Admin Settings Backup & Restore (Separate from Band Backups) */}
      {user?.is_instance_admin && adminCfg && (
        <section className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="font-bold text-base flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-amber-400" /> Instance Admin
              Settings Backup & Restore
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Export and restore server-level configuration (public signup,
              Google Places API key, and SMTP credentials) separately from
              band-level backups.
            </p>
          </div>

          {adminBackupMsg && (
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs rounded-lg">
              {adminBackupMsg}
            </div>
          )}
          {adminBackupErr && (
            <div className="p-3 bg-red-500/10 border border-red-500/30 text-red-300 text-xs rounded-lg">
              {adminBackupErr}
            </div>
          )}
          {adminImportResult && (
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs rounded-lg space-y-1">
              <div className="font-semibold">
                Instance settings restored ({adminImportResult.restored_fields.length}{" "}
                fields updated).
              </div>
              {adminImportResult.preserved_secrets.length > 0 && (
                <div className="text-emerald-200/80">
                  Existing secrets preserved:{" "}
                  {adminImportResult.preserved_secrets.join(", ")}.
                </div>
              )}
            </div>
          )}

          {/* Export Sub-section */}
          <div className="p-4 bg-zinc-950/70 border border-zinc-800 rounded-lg space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-zinc-100">
                  Export Instance Settings
                </div>
                <div className="text-xs text-zinc-400">
                  Optionally protect exported API keys and SMTP passwords with a
                  passphrase.
                </div>
              </div>
              <button
                type="button"
                onClick={handleExportAdminSettings}
                disabled={adminExporting}
                className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-zinc-100 rounded-lg text-xs font-medium flex items-center gap-2 cursor-pointer"
              >
                {adminExportPassphrase.trim() ? (
                  <Lock className="w-3.5 h-3.5 text-amber-400" />
                ) : (
                  <Download className="w-3.5 h-3.5 text-amber-400" />
                )}
                {adminExporting
                  ? "Exporting..."
                  : adminExportPassphrase.trim()
                    ? "Download Encrypted Backup"
                    : "Download Settings JSON"}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={adminExportIncludeSecrets}
                  onChange={(e) =>
                    setAdminExportIncludeSecrets(e.target.checked)
                  }
                  className="accent-amber-500"
                />
                Include Google Places API key & SMTP password
              </label>

              <div className="relative">
                <KeyRound className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  placeholder="Optional encryption passphrase (6+ chars)"
                  value={adminExportPassphrase}
                  onChange={(e) => setAdminExportPassphrase(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 bg-zinc-950 border border-zinc-700 rounded-lg text-xs text-zinc-100"
                />
              </div>
            </div>

            {adminExportIncludeSecrets && !adminExportPassphrase.trim() && (
              <div className="flex items-center gap-2 text-[11px] text-amber-300/90 bg-amber-500/10 border border-amber-500/25 px-3 py-1.5 rounded-lg">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Without a passphrase, API keys and SMTP passwords are exported
                  as plaintext JSON. Add a passphrase above or store the file
                  securely.
                </span>
              </div>
            )}
          </div>

          {/* Restore Sub-section */}
          <div className="p-4 bg-zinc-950/70 border border-zinc-800 rounded-lg space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-zinc-100">
                  Restore Instance Settings
                </div>
                <div className="text-xs text-zinc-400">
                  Upload a RiotBase instance settings JSON file (plaintext or
                  passphrase-encrypted).
                </div>
              </div>
              <div>
                <input
                  ref={adminBackupFileRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleSelectAdminBackupFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => adminBackupFileRef.current?.click()}
                  className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-100 rounded-lg text-xs font-medium flex items-center gap-2 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-amber-400" />
                  Select Settings File
                </button>
              </div>
            </div>

            {adminImportRaw && (
              <div className="p-4 bg-zinc-900 border border-zinc-700 rounded-lg space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono text-amber-400">
                        {adminImportFileName}
                      </span>
                      {adminImportRaw.encrypted ? (
                        <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 inline-flex items-center gap-1">
                          <Lock className="w-2.5 h-2.5" /> Encrypted
                        </span>
                      ) : (
                        <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">
                          Plaintext JSON
                        </span>
                      )}
                    </div>
                    {adminImportRaw.exported_at_utc && (
                      <div className="text-xs text-zinc-400 mt-0.5">
                        Exported{" "}
                        {new Date(
                          adminImportRaw.exported_at_utc,
                        ).toLocaleString()}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAdminImportRaw(null);
                      setAdminImportFileName("");
                      setAdminImportPassphrase("");
                      setAdminPreview(null);
                      setAdminBackupErr(null);
                    }}
                    className="text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
                  >
                    Clear
                  </button>
                </div>

                {adminImportRaw.encrypted && (
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative flex-1 min-w-[200px]">
                      <KeyRound className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="password"
                        placeholder="Enter backup passphrase to decrypt"
                        value={adminImportPassphrase}
                        onChange={(e) => {
                          setAdminImportPassphrase(e.target.value);
                          if (adminPreview) setAdminPreview(null);
                        }}
                        className="w-full pl-8 pr-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-xs text-zinc-100"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleDecryptPreviewAdminBackup}
                      disabled={
                        adminPreviewing || !adminImportPassphrase.trim()
                      }
                      className="px-3 py-2 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-zinc-100 rounded-lg text-xs font-medium cursor-pointer"
                    >
                      {adminPreviewing ? "Decrypting..." : "Decrypt & Preview"}
                    </button>
                  </div>
                )}

                {adminPreview && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div className="p-2.5 bg-zinc-950 border border-zinc-800 rounded-lg">
                      <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                        Public Signup
                      </div>
                      <div className="text-zinc-200 font-medium mt-0.5">
                        {adminPreview.allow_public_signup === null
                          ? "Unchanged"
                          : adminPreview.allow_public_signup
                            ? "Allowed"
                            : "Invite-only"}
                      </div>
                    </div>

                    <div className="p-2.5 bg-zinc-950 border border-zinc-800 rounded-lg">
                      <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                        Google Places API Key
                      </div>
                      <div className="text-zinc-200 font-medium mt-0.5">
                        {adminPreview.has_google_places_key
                          ? "Included in backup"
                          : "Not included"}
                      </div>
                    </div>

                    <div className="p-2.5 bg-zinc-950 border border-zinc-800 rounded-lg">
                      <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                        SMTP Server
                      </div>
                      <div className="text-zinc-200 font-mono text-[11px] mt-0.5 truncate">
                        {adminPreview.smtp_host
                          ? `${adminPreview.smtp_host}:${adminPreview.smtp_port ?? 587}`
                          : "Not configured"}
                      </div>
                    </div>

                    <div className="p-2.5 bg-zinc-950 border border-zinc-800 rounded-lg">
                      <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                        SMTP Credentials
                      </div>
                      <div className="text-zinc-200 font-medium mt-0.5 truncate">
                        {adminPreview.smtp_user || "No username"} •{" "}
                        {adminPreview.has_smtp_pass
                          ? "Password included"
                          : "Password omitted"}
                      </div>
                    </div>
                  </div>
                )}

                <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={adminPreserveSecrets}
                    onChange={(e) => setAdminPreserveSecrets(e.target.checked)}
                    className="accent-amber-500"
                  />
                  Keep existing Google Places key and SMTP password if omitted
                  from this backup
                </label>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleRestoreAdminSettings}
                    disabled={
                      adminImporting ||
                      (adminImportRaw.encrypted &&
                        !adminImportPassphrase.trim())
                    }
                    className="px-4 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-semibold rounded-lg text-xs cursor-pointer"
                  >
                    {adminImporting
                      ? "Restoring..."
                      : "Restore Instance Settings"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
