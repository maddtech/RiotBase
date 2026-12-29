import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  BookUser,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Globe,
  Mail,
  MapPin,
  Music2,
  Phone,
  Plus,
  Search,
  Send,
  Sparkles,
  Star,
  Trash2,
  Users,
  X,
} from "lucide-react";
import {
  api,
  type BandEvent,
  type BandMember,
  type Venue,
} from "../../api/client";
import { useApp } from "../../context/AppContext";
import {
  CONTACT_METHOD_OPTIONS,
  CONTACT_TYPE_META,
  CONTACT_TYPE_ORDER,
  isFollowUpOverdue,
  normalizeExternalUrl,
  OUTREACH_STATUS_META,
  OUTREACH_STATUS_ORDER,
  rolodexApi,
  splitGenres,
  todayIsoDate,
  type ContactMethod,
  type OutreachStatus,
  type RolodexContact,
  type RolodexContactType,
  type RolodexOutreach,
  type RolodexSummary,
  type SceneFinderResult,
  type SceneMarketSummary,
  type SceneVenue,
} from "./api";

type ActiveTab = "contacts" | "scene" | "outreach";

function csvEscape(val: string | number | boolean | null | undefined): string {
  const s = val == null ? "" : String(val);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export const RolodexPage: React.FC = () => {
  const { activeBand, user } = useApp();
  const bandId = activeBand?.id;

  const [tab, setTab] = useState<ActiveTab>("contacts");
  const [summary, setSummary] = useState<RolodexSummary | null>(null);
  const [contacts, setContacts] = useState<RolodexContact[]>([]);
  const [outreachList, setOutreachList] = useState<RolodexOutreach[]>([]);
  const [venues, setVenues] = useState<Venue[]>([]);
  const [events, setEvents] = useState<BandEvent[]>([]);
  const [members, setMembers] = useState<BandMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Contacts tab filters
  const [contactSearch, setContactSearch] = useState("");
  const [filterType, setFilterType] = useState<RolodexContactType | "">("");
  const [filterMarket, setFilterMarket] = useState("");
  const [filterGenre, setFilterGenre] = useState("");
  const [favoritesOnly, setFavoritesOnly] = useState(false);

  // Regional Scene & Bill Builder state
  const [sceneCity, setSceneCity] = useState("");
  const [sceneState, setSceneState] = useState("");
  const [sceneGenre, setSceneGenre] = useState("");
  const [sceneSearch, setSceneSearch] = useState("");
  const [sceneResult, setSceneResult] = useState<SceneFinderResult | null>(
    null,
  );

  // Interactive Bill Builder tray
  const [billBandIds, setBillBandIds] = useState<string[]>([]);
  const [billVenue, setBillVenue] = useState<SceneVenue | null>(null);
  const [billPromoter, setBillPromoter] = useState<RolodexContact | null>(null);
  const [billTargetDate, setBillTargetDate] = useState("");

  // Outreach tab filters
  const [outreachSearch, setOutreachSearch] = useState("");
  const [outreachStatusFilter, setOutreachStatusFilter] = useState<
    OutreachStatus | ""
  >("");
  const [outreachCityFilter, setOutreachCityFilter] = useState("");
  const [overdueOnly, setOverdueOnly] = useState(false);

  // Contact Modal state
  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [editingContact, setEditingContact] = useState<RolodexContact | null>(
    null,
  );
  const [cName, setCName] = useState("");
  const [cType, setCType] = useState<RolodexContactType>("promoter");
  const [cOrg, setCOrg] = useState("");
  const [cVenueId, setCVenueId] = useState("");
  const [cCity, setCCity] = useState("");
  const [cState, setCState] = useState("");
  const [cGenre, setCGenre] = useState("");
  const [cEmail, setCEmail] = useState("");
  const [cPhone, setCPhone] = useState("");
  const [cWebsite, setCWebsite] = useState("");
  const [cSocial, setCSocial] = useState("");
  const [cMethod, setCMethod] = useState<ContactMethod | "">("");
  const [cDraw, setCDraw] = useState("");
  const [cNotes, setCNotes] = useState("");
  const [cFavorite, setCFavorite] = useState(false);
  const [savingContact, setSavingContact] = useState(false);
  const [contactFormErr, setContactFormErr] = useState<string | null>(null);

  // Outreach Modal state
  const [outreachModalOpen, setOutreachModalOpen] = useState(false);
  const [editingOutreach, setEditingOutreach] =
    useState<RolodexOutreach | null>(null);
  const [oTitle, setOTitle] = useState("");
  const [oContactId, setOContactId] = useState("");
  const [oVenueId, setOVenueId] = useState("");
  const [oEventId, setOEventId] = useState("");
  const [oCity, setOCity] = useState("");
  const [oState, setOState] = useState("");
  const [oTargetDate, setOTargetDate] = useState("");
  const [oStatus, setOStatus] = useState<OutreachStatus>("not_contacted");
  const [oChannel, setOChannel] = useState<ContactMethod | "">("");
  const [oLastContacted, setOLastContacted] = useState("");
  const [oFollowUpDate, setOFollowUpDate] = useState("");
  const [oOwnerId, setOOwnerId] = useState("");
  const [oNotes, setONotes] = useState("");
  const [savingOutreach, setSavingOutreach] = useState(false);
  const [outreachFormErr, setOutreachFormErr] = useState<string | null>(null);

  const flashNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => {
      setNotice((curr) => (curr === msg ? null : curr));
    }, 3500);
  };

  const copyText = (key: string, text: string, label?: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    if (label) flashNotice(label);
    setTimeout(() => {
      setCopiedKey((curr) => (curr === key ? null : curr));
    }, 2000);
  };

  const loadAll = useCallback(async () => {
    if (!bandId) return;
    setLoading(true);
    setError(null);
    try {
      const [sumData, contactData, outreachData, venueData, eventData, memData] =
        await Promise.all([
          rolodexApi.getSummary(bandId),
          rolodexApi.listContacts(bandId),
          rolodexApi.listOutreach(bandId),
          api.listVenues(bandId),
          api.listEvents(bandId),
          api.listMembers(bandId),
        ]);
      setSummary(sumData);
      setContacts(contactData);
      setOutreachList(outreachData);
      setVenues(venueData);
      setEvents(eventData);
      setMembers(memData);
    } catch (e: any) {
      setError(e.message || "Failed to load band rolodex.");
    } finally {
      setLoading(false);
    }
  }, [bandId]);

  useEffect(() => {
    if (!bandId) return;
    let cancelled = false;
    Promise.all([
      rolodexApi.getSummary(bandId),
      rolodexApi.listContacts(bandId),
      rolodexApi.listOutreach(bandId),
      api.listVenues(bandId),
      api.listEvents(bandId),
      api.listMembers(bandId),
    ])
      .then(
        ([sumData, contactData, outreachData, venueData, eventData, memData]) => {
          if (cancelled) return;
          setSummary(sumData);
          setContacts(contactData);
          setOutreachList(outreachData);
          setVenues(venueData);
          setEvents(eventData);
          setMembers(memData);
          setError(null);
        },
      )
      .catch((e: any) => {
        if (!cancelled) {
          setError(e.message || "Failed to load band rolodex.");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [bandId]);

  useEffect(() => {
    if (tab !== "scene" || !bandId) return;
    let cancelled = false;
    rolodexApi
      .findScene(bandId, {
        city: sceneCity || undefined,
        state: sceneState || undefined,
        genre: sceneGenre || undefined,
        q: sceneSearch || undefined,
      })
      .then((data) => {
        if (!cancelled) {
          setSceneResult(data);
        }
      })
      .catch(() => {
        // Keep previous result on transient error
      });
    return () => {
      cancelled = true;
    };
  }, [
    tab,
    bandId,
    sceneCity,
    sceneState,
    sceneGenre,
    sceneSearch,
    contacts.length,
    outreachList.length,
  ]);

  const filteredContacts = useMemo(() => {
    const q = contactSearch.trim().toLowerCase();
    return contacts.filter((c) => {
      if (filterType && c.contact_type !== filterType) return false;
      if (favoritesOnly && !c.is_favorite) return false;
      if (filterMarket) {
        const label = c.city
          ? c.state
            ? `${c.city}, ${c.state}`
            : c.city
          : "";
        if (label.toLowerCase() !== filterMarket.toLowerCase()) return false;
      }
      if (filterGenre) {
        const hay = (c.genre || "").toLowerCase();
        if (!hay.includes(filterGenre.toLowerCase())) return false;
      }
      if (q) {
        const hay = [
          c.name,
          c.organization || "",
          c.venue_name || "",
          c.city || "",
          c.state || "",
          c.genre || "",
          c.email || "",
          c.phone || "",
          c.social_handle || "",
          c.notes || "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    contacts,
    contactSearch,
    filterType,
    filterMarket,
    filterGenre,
    favoritesOnly,
  ]);

  const filteredOutreach = useMemo(() => {
    const q = outreachSearch.trim().toLowerCase();
    return outreachList.filter((o) => {
      if (outreachStatusFilter && o.status !== outreachStatusFilter)
        return false;
      if (overdueOnly && !isFollowUpOverdue(o)) return false;
      if (outreachCityFilter) {
        const label = o.target_city
          ? o.target_state
            ? `${o.target_city}, ${o.target_state}`
            : o.target_city
          : "";
        if (label.toLowerCase() !== outreachCityFilter.toLowerCase())
          return false;
      }
      if (q) {
        const hay = [
          o.title,
          o.contact_name || "",
          o.venue_name || "",
          o.target_city || "",
          o.target_state || "",
          o.owner_display_name || "",
          o.notes || "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    outreachList,
    outreachSearch,
    outreachStatusFilter,
    outreachCityFilter,
    overdueOnly,
  ]);

  const selectedBillBands = useMemo(
    () => contacts.filter((c) => billBandIds.includes(c.id)),
    [contacts, billBandIds],
  );

  // --- Contact Modal Handlers ---

  const openCreateContactModal = (preset?: {
    contact_type?: RolodexContactType;
    city?: string;
    state?: string;
  }) => {
    setEditingContact(null);
    setCName("");
    setCType(preset?.contact_type || "promoter");
    setCOrg("");
    setCVenueId("");
    setCCity(preset?.city || "");
    setCState(preset?.state || "");
    setCGenre("");
    setCEmail("");
    setCPhone("");
    setCWebsite("");
    setCSocial("");
    setCMethod("email");
    setCDraw("");
    setCNotes("");
    setCFavorite(false);
    setContactFormErr(null);
    setContactModalOpen(true);
  };

  const openEditContactModal = (c: RolodexContact) => {
    setEditingContact(c);
    setCName(c.name);
    setCType(c.contact_type);
    setCOrg(c.organization || "");
    setCVenueId(c.venue_id || "");
    setCCity(c.city || "");
    setCState(c.state || "");
    setCGenre(c.genre || "");
    setCEmail(c.email || "");
    setCPhone(c.phone || "");
    setCWebsite(c.website || "");
    setCSocial(c.social_handle || "");
    setCMethod(c.preferred_contact_method || "");
    setCDraw(c.draw_estimate || "");
    setCNotes(c.notes || "");
    setCFavorite(c.is_favorite);
    setContactFormErr(null);
    setContactModalOpen(true);
  };

  const handleVenueSelectionInContactForm = (venueId: string) => {
    setCVenueId(venueId);
    if (venueId) {
      const v = venues.find((x) => x.id === venueId);
      if (v) {
        if (!cCity.trim() && v.city) setCCity(v.city);
        if (!cState.trim() && v.state) setCState(v.state);
        if (!cOrg.trim()) setCOrg(v.name);
      }
    }
  };

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bandId) return;
    if (!cName.trim()) {
      setContactFormErr("Contact or band name is required.");
      return;
    }
    setSavingContact(true);
    setContactFormErr(null);
    try {
      const payload = {
        name: cName.trim(),
        contact_type: cType,
        organization: cOrg.trim() || null,
        venue_id: cVenueId || null,
        city: cCity.trim() || null,
        state: cState.trim() || null,
        genre: cGenre.trim() || null,
        email: cEmail.trim() || null,
        phone: cPhone.trim() || null,
        website: cWebsite.trim() || null,
        social_handle: cSocial.trim() || null,
        preferred_contact_method: cMethod || null,
        draw_estimate: cDraw.trim() || null,
        notes: cNotes.trim() || null,
        is_favorite: cFavorite,
      };
      if (editingContact) {
        await rolodexApi.updateContact(bandId, editingContact.id, payload);
        flashNotice(`Updated ${payload.name}.`);
      } else {
        await rolodexApi.createContact(bandId, payload);
        flashNotice(`Added ${payload.name} to the rolodex.`);
      }
      setContactModalOpen(false);
      await loadAll();
    } catch (err: any) {
      setContactFormErr(err.message || "Failed to save contact.");
    } finally {
      setSavingContact(false);
    }
  };

  const handleToggleFavorite = async (c: RolodexContact) => {
    if (!bandId) return;
    try {
      const updated = await rolodexApi.updateContact(bandId, c.id, {
        is_favorite: !c.is_favorite,
      });
      setContacts((prev) =>
        prev.map((item) => (item.id === c.id ? updated : item)),
      );
      if (summary) {
        setSummary({
          ...summary,
          favorite_contacts:
            summary.favorite_contacts + (updated.is_favorite ? 1 : -1),
        });
      }
    } catch (err: any) {
      setError(err.message || "Failed to update favorite.");
    }
  };

  const handleDeleteContact = async (c: RolodexContact) => {
    if (!bandId) return;
    if (
      !confirm(
        `Delete "${c.name}" from the rolodex? Existing outreach history will be preserved.`,
      )
    ) {
      return;
    }
    try {
      await rolodexApi.deleteContact(bandId, c.id);
      setBillBandIds((prev) => prev.filter((id) => id !== c.id));
      if (billPromoter?.id === c.id) setBillPromoter(null);
      flashNotice(`Removed ${c.name} from rolodex.`);
      await loadAll();
    } catch (err: any) {
      setError(err.message || "Failed to delete contact.");
    }
  };

  // --- Outreach Modal Handlers ---

  const openCreateOutreachModal = (preset?: {
    title?: string;
    contact?: RolodexContact | null;
    venue?: SceneVenue | Venue | null;
    city?: string | null;
    state?: string | null;
    targetDate?: string;
    notes?: string;
  }) => {
    setEditingOutreach(null);
    const contact = preset?.contact || null;
    const venue = preset?.venue || null;
    const defaultCity = preset?.city || venue?.city || contact?.city || "";
    const defaultState = preset?.state || venue?.state || contact?.state || "";

    const defaultTitle =
      preset?.title ||
      (venue && defaultCity
        ? `${venue.name} (${defaultCity}) Pitch`
        : contact
          ? `Booking Pitch — ${contact.name}`
          : defaultCity
            ? `${defaultCity} Show Pitch`
            : "");

    setOTitle(defaultTitle);
    setOContactId(contact?.id || "");
    setOVenueId(venue?.id || contact?.venue_id || "");
    setOEventId("");
    setOCity(defaultCity);
    setOState(defaultState);
    setOTargetDate(preset?.targetDate || "");
    setOStatus("not_contacted");
    setOChannel(contact?.preferred_contact_method || "email");
    setOLastContacted("");
    setOFollowUpDate("");
    setOOwnerId(user?.id || members[0]?.user_id || "");
    setONotes(preset?.notes || "");
    setOutreachFormErr(null);
    setOutreachModalOpen(true);
  };

  const openEditOutreachModal = (item: RolodexOutreach) => {
    setEditingOutreach(item);
    setOTitle(item.title);
    setOContactId(item.contact_id || "");
    setOVenueId(item.venue_id || "");
    setOEventId(item.event_id || "");
    setOCity(item.target_city || "");
    setOState(item.target_state || "");
    setOTargetDate(item.target_date || "");
    setOStatus(item.status);
    setOChannel(item.channel || "");
    setOLastContacted(item.last_contacted_at || "");
    setOFollowUpDate(item.follow_up_date || "");
    setOOwnerId(item.owner_user_id || "");
    setONotes(item.notes || "");
    setOutreachFormErr(null);
    setOutreachModalOpen(true);
  };

  const handleContactChangeInOutreachForm = (contactId: string) => {
    setOContactId(contactId);
    const c = contacts.find((x) => x.id === contactId);
    if (!c) return;
    if (!oCity.trim() && c.city) setOCity(c.city);
    if (!oState.trim() && c.state) setOState(c.state);
    if (!oVenueId && c.venue_id) setOVenueId(c.venue_id);
    if (!oChannel && c.preferred_contact_method) {
      setOChannel(c.preferred_contact_method);
    }
  };

  const handleVenueChangeInOutreachForm = (venueId: string) => {
    setOVenueId(venueId);
    const v = venues.find((x) => x.id === venueId);
    if (!v) return;
    if (!oCity.trim() && v.city) setOCity(v.city);
    if (!oState.trim() && v.state) setOState(v.state);
  };

  const handleSaveOutreach = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bandId) return;
    if (!oTitle.trim()) {
      setOutreachFormErr("Pitch title is required.");
      return;
    }
    setSavingOutreach(true);
    setOutreachFormErr(null);
    try {
      const payload = {
        title: oTitle.trim(),
        contact_id: oContactId || null,
        venue_id: oVenueId || null,
        event_id: oEventId || null,
        target_city: oCity.trim() || null,
        target_state: oState.trim() || null,
        target_date: oTargetDate || null,
        status: oStatus,
        channel: oChannel || null,
        last_contacted_at: oLastContacted || null,
        follow_up_date: oFollowUpDate || null,
        owner_user_id: oOwnerId || null,
        notes: oNotes.trim() || null,
      };
      if (editingOutreach) {
        await rolodexApi.updateOutreach(bandId, editingOutreach.id, payload);
        flashNotice(`Updated pitch "${payload.title}".`);
      } else {
        await rolodexApi.createOutreach(bandId, payload);
        flashNotice(`Logged pitch "${payload.title}".`);
      }
      setOutreachModalOpen(false);
      await loadAll();
    } catch (err: any) {
      setOutreachFormErr(err.message || "Failed to save outreach entry.");
    } finally {
      setSavingOutreach(false);
    }
  };

  const handleQuickOutreachStatus = async (
    item: RolodexOutreach,
    nextStatus: OutreachStatus,
  ) => {
    if (!bandId || item.status === nextStatus) return;
    try {
      await rolodexApi.updateOutreach(bandId, item.id, {
        status: nextStatus,
        ...(nextStatus === "reached_out" && !item.last_contacted_at
          ? { last_contacted_at: todayIsoDate() }
          : {}),
      });
      flashNotice(
        `Marked "${item.title}" as ${OUTREACH_STATUS_META[nextStatus].label}.`,
      );
      await loadAll();
    } catch (err: any) {
      setError(err.message || "Failed to update outreach status.");
    }
  };

  const handleDeleteOutreach = async (item: RolodexOutreach) => {
    if (!bandId) return;
    if (!confirm(`Delete outreach pitch "${item.title}"?`)) return;
    try {
      await rolodexApi.deleteOutreach(bandId, item.id);
      flashNotice(`Deleted "${item.title}".`);
      await loadAll();
    } catch (err: any) {
      setError(err.message || "Failed to delete outreach entry.");
    }
  };

  // --- Bill Builder Helpers ---

  const toggleBandOnBill = (contactId: string) => {
    setBillBandIds((prev) =>
      prev.includes(contactId)
        ? prev.filter((id) => id !== contactId)
        : [...prev, contactId],
    );
  };

  const selectMarket = (market: SceneMarketSummary) => {
    setSceneCity(market.city);
    setSceneState(market.state || "");
    setTab("scene");
  };

  const buildPitchText = () => {
    const marketStr = [sceneCity, sceneState].filter(Boolean).join(", ");
    const lines: string[] = [];
    lines.push(
      `Booking Pitch — ${activeBand?.name || "Our Band"}${marketStr ? ` (${marketStr})` : ""}`,
    );
    if (billTargetDate) lines.push(`Target Date: ${billTargetDate}`);
    if (billVenue) {
      lines.push(
        `Target Venue: ${billVenue.name}${billVenue.booking_contact ? ` (${billVenue.booking_contact})` : ""}`,
      );
    }
    if (billPromoter) {
      lines.push(
        `Contact: ${billPromoter.name}${billPromoter.email ? ` <${billPromoter.email}>` : ""}`,
      );
    }
    if (selectedBillBands.length > 0) {
      lines.push("");
      lines.push("Proposed Bill / Local Support:");
      lines.push(`- ${activeBand?.name || "Us"} (Touring / Co-Bill)`);
      for (const sb of selectedBillBands) {
        const meta = [
          sb.genre,
          sb.draw_estimate ? `draw: ${sb.draw_estimate}` : null,
          sb.social_handle || sb.website || sb.email,
        ]
          .filter(Boolean)
          .join(" • ");
        lines.push(`- ${sb.name}${meta ? ` (${meta})` : ""}`);
      }
    }
    return lines.join("\n");
  };

  const handleCopyBillPitch = () => {
    const text = buildPitchText();
    copyText("bill-pitch", text, "Copied bill pitch summary to clipboard.");
  };

  const handleCreateOutreachFromBill = () => {
    const marketStr = [sceneCity, sceneState].filter(Boolean).join(", ");
    const venueLabel = billVenue?.name || billPromoter?.organization || "";
    const title = [
      venueLabel || marketStr || "Regional Show",
      billTargetDate || "Booking Pitch",
    ]
      .filter(Boolean)
      .join(" — ");

    openCreateOutreachModal({
      title,
      contact: billPromoter,
      venue: billVenue,
      city: sceneCity || billVenue?.city || billPromoter?.city || "",
      state: sceneState || billVenue?.state || billPromoter?.state || "",
      targetDate: billTargetDate,
      notes: buildPitchText(),
    });
  };

  // --- CSV Export ---

  const handleExportContactsCsv = () => {
    if (!activeBand) return;
    const headers = [
      "Name",
      "Type",
      "Organization",
      "Venue",
      "City",
      "State",
      "Genre",
      "Email",
      "Phone",
      "Social Handle",
      "Website",
      "Preferred Method",
      "Draw Estimate",
      "Favorite",
      "Notes",
    ];
    const rows = filteredContacts.map((c) => [
      c.name,
      CONTACT_TYPE_META[c.contact_type].label,
      c.organization || "",
      c.venue_name || "",
      c.city || "",
      c.state || "",
      c.genre || "",
      c.email || "",
      c.phone || "",
      c.social_handle || "",
      c.website || "",
      c.preferred_contact_method || "",
      c.draw_estimate || "",
      c.is_favorite ? "Yes" : "No",
      c.notes || "",
    ]);
    const csv = [headers, ...rows]
      .map((line) => line.map(csvEscape).join(","))
      .join("\r\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeBand.slug}-rolodex-${todayIsoDate()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!activeBand) return null;

  const activeOutreachCount =
    (summary?.outreach_by_status?.not_contacted || 0) +
    (summary?.outreach_by_status?.reached_out || 0) +
    (summary?.outreach_by_status?.follow_up || 0);
  const confirmedOutreachCount = summary?.outreach_by_status?.confirmed || 0;

  return (
    <div className="max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2.5">
            <BookUser className="w-6 h-6 text-amber-400" />
            DIY Rolodex & Scene Networking
          </h1>
          <p className="text-sm text-zinc-400 mt-0.5">
            Private booking directory, regional bill builder, and outreach
            tracker for {activeBand.name}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportContactsCsv}
            disabled={filteredContacts.length === 0}
            className="px-3 py-2 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-zinc-200 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-amber-400" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => openCreateOutreachModal()}
            className="px-3.5 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-zinc-700 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5 text-amber-400" />
            Log Outreach
          </button>
          <button
            type="button"
            onClick={() => openCreateContactModal()}
            className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold rounded-lg text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Contact
          </button>
        </div>
      </div>

      {notice && (
        <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs rounded-lg flex items-center justify-between gap-2">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-emerald-400 hover:text-emerald-200 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div className="p-3 bg-red-500/10 border border-red-500/30 text-red-300 text-xs rounded-lg">
          {error}
        </div>
      )}

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-amber-400" />
            Scene Contacts
          </div>
          <div className="text-2xl font-bold text-zinc-100 mt-1">
            {summary?.total_contacts ?? 0}
          </div>
          <div className="text-[11px] text-zinc-400 mt-1">
            {summary?.sister_bands_count ?? 0} sister bands •{" "}
            {summary?.promoters_and_buyers_count ?? 0} promoters/buyers
          </div>
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-sky-400" />
            Markets Covered
          </div>
          <div className="text-2xl font-bold text-zinc-100 mt-1">
            {summary?.markets_count ?? 0}
          </div>
          <div className="text-[11px] text-zinc-400 mt-1">
            {summary?.genres.length ?? 0} scene genre tags tracked
          </div>
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
            <Send className="w-3.5 h-3.5 text-amber-400" />
            Active Outreach
          </div>
          <div className="text-2xl font-bold text-zinc-100 mt-1">
            {activeOutreachCount}
          </div>
          <div className="text-[11px] mt-1">
            {(summary?.overdue_follow_ups ?? 0) > 0 ? (
              <span className="text-amber-400 font-medium">
                {summary?.overdue_follow_ups} follow-up
                {summary?.overdue_follow_ups === 1 ? "" : "s"} due now
              </span>
            ) : (
              <span className="text-zinc-400">
                {summary?.outreach_by_status?.follow_up ?? 0} awaiting follow-up
              </span>
            )}
          </div>
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            Confirmed Bookings
          </div>
          <div className="text-2xl font-bold text-emerald-400 mt-1">
            {confirmedOutreachCount}
          </div>
          <div className="text-[11px] text-zinc-400 mt-1">
            of {summary?.outreach_total ?? 0} total booking pitches
          </div>
        </div>
      </div>

      {/* Tab Bar */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-zinc-800 pb-2">
        {[
          {
            id: "contacts" as ActiveTab,
            label: "Contact Directory",
            icon: BookUser,
            count: contacts.length,
          },
          {
            id: "scene" as ActiveTab,
            label: "Regional Scene & Bill Builder",
            icon: Compass,
            count: summary?.markets_count ?? 0,
          },
          {
            id: "outreach" as ActiveTab,
            label: "Outreach Tracker",
            icon: Send,
            count: outreachList.length,
            alertCount: summary?.overdue_follow_ups ?? 0,
          },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer ${
                active
                  ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                  : "text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900 border border-transparent"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
              <span className="px-1.5 py-0.5 rounded bg-zinc-950/70 text-[10px] font-mono text-zinc-400">
                {item.count}
              </span>
              {item.alertCount ? (
                <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-mono">
                  {item.alertCount} due
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-zinc-400">
          Loading rolodex...
        </div>
      ) : (
        <>
          {/* ================= TAB 1: CONTACTS DIRECTORY ================= */}
          {tab === "contacts" && (
            <div className="space-y-4">
              {/* Filter Bar */}
              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div className="relative lg:col-span-2">
                  <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={contactSearch}
                    onChange={(e) => setContactSearch(e.target.value)}
                    placeholder="Search name, city, genre, venue, notes..."
                    className="w-full pl-9 pr-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-xs text-zinc-100 placeholder-zinc-500"
                  />
                </div>

                <select
                  value={filterType}
                  onChange={(e) =>
                    setFilterType(e.target.value as RolodexContactType | "")
                  }
                  className="px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-xs text-zinc-200"
                >
                  <option value="">All Contact Types</option>
                  {CONTACT_TYPE_ORDER.map((t) => (
                    <option key={t} value={t}>
                      {CONTACT_TYPE_META[t].label}
                    </option>
                  ))}
                </select>

                <select
                  value={filterMarket}
                  onChange={(e) => setFilterMarket(e.target.value)}
                  className="px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-xs text-zinc-200"
                >
                  <option value="">All Cities / Markets</option>
                  {(summary?.markets || []).map((m) => (
                    <option key={m.label} value={m.label}>
                      {m.label} ({m.contact_count})
                    </option>
                  ))}
                </select>

                <div className="flex items-center gap-2">
                  <select
                    value={filterGenre}
                    onChange={(e) => setFilterGenre(e.target.value)}
                    className="flex-1 min-w-0 px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-xs text-zinc-200"
                  >
                    <option value="">All Genres</option>
                    {(summary?.genres || []).map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => setFavoritesOnly((prev) => !prev)}
                    title="Filter favorites only"
                    className={`p-2 rounded-lg border text-xs cursor-pointer shrink-0 ${
                      favoritesOnly
                        ? "bg-amber-500/20 border-amber-500/40 text-amber-300"
                        : "bg-zinc-950 border-zinc-700 text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    <Star
                      className={`w-4 h-4 ${favoritesOnly ? "fill-amber-400" : ""}`}
                    />
                  </button>
                </div>
              </div>

              {filteredContacts.length === 0 ? (
                <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-10 text-center space-y-3">
                  <BookUser className="w-8 h-8 text-zinc-600 mx-auto" />
                  <div className="text-sm font-medium text-zinc-200">
                    {contacts.length === 0
                      ? "Your band's rolodex is empty"
                      : "No contacts match the active filters"}
                  </div>
                  <p className="text-xs text-zinc-400 max-w-md mx-auto">
                    {contacts.length === 0
                      ? "Add promoters, talent buyers, sound engineers, photographers, press, and sister bands tagged by city and genre to build bills and track pitches."
                      : "Try clearing a city, genre, or type filter."}
                  </p>
                  {contacts.length === 0 && (
                    <button
                      type="button"
                      onClick={() => openCreateContactModal()}
                      className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold rounded-lg text-xs inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" /> Add First Contact
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredContacts.map((c) => {
                    const meta = CONTACT_TYPE_META[c.contact_type];
                    const genreTags = splitGenres(c.genre);
                    const locationLabel = [c.city, c.state]
                      .filter(Boolean)
                      .join(", ");

                    return (
                      <div
                        key={c.id}
                        className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex flex-col justify-between gap-3 hover:border-zinc-700 transition-colors"
                      >
                        <div className="space-y-2.5">
                          {/* Top row */}
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="font-bold text-sm text-zinc-100 truncate">
                                  {c.name}
                                </h3>
                                <span
                                  className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded ${meta.badgeClass}`}
                                >
                                  {meta.shortLabel}
                                </span>
                              </div>
                              {(c.organization || c.venue_name) && (
                                <div className="text-xs text-zinc-400 mt-0.5 flex items-center gap-1.5 truncate">
                                  <Building2 className="w-3 h-3 shrink-0 text-zinc-500" />
                                  <span className="truncate">
                                    {c.organization}
                                    {c.organization &&
                                    c.venue_name &&
                                    c.organization.toLowerCase() !==
                                      c.venue_name.toLowerCase()
                                      ? ` • ${c.venue_name}`
                                      : !c.organization
                                        ? c.venue_name
                                        : ""}
                                  </span>
                                </div>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => handleToggleFavorite(c)}
                              title={
                                c.is_favorite
                                  ? "Remove favorite"
                                  : "Pin as favorite"
                              }
                              className="p-1.5 rounded-lg text-zinc-500 hover:text-amber-400 hover:bg-zinc-800 cursor-pointer shrink-0"
                            >
                              <Star
                                className={`w-4 h-4 ${
                                  c.is_favorite
                                    ? "fill-amber-400 text-amber-400"
                                    : ""
                                }`}
                              />
                            </button>
                          </div>

                          {/* Location + Genres + Draw */}
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            {locationLabel && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSceneCity(c.city || "");
                                  setSceneState(c.state || "");
                                  setTab("scene");
                                }}
                                title="Open this market in Regional Scene Finder"
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800 text-zinc-300 hover:border-amber-500/40 hover:text-amber-300 cursor-pointer"
                              >
                                <MapPin className="w-3 h-3 text-amber-400" />
                                {locationLabel}
                              </button>
                            )}
                            {genreTags.map((g) => (
                              <span
                                key={g}
                                className="px-2 py-0.5 rounded bg-zinc-800/80 text-zinc-300"
                              >
                                {g}
                              </span>
                            ))}
                            {c.draw_estimate && (
                              <span className="px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800 text-zinc-400">
                                Draw: {c.draw_estimate}
                              </span>
                            )}
                          </div>

                          {/* Contact Channels */}
                          <div className="space-y-1 text-xs text-zinc-300 pt-1">
                            {c.email && (
                              <div className="flex items-center gap-2 min-w-0">
                                <Mail className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                                <a
                                  href={`mailto:${c.email}`}
                                  className="hover:text-amber-300 truncate"
                                >
                                  {c.email}
                                </a>
                                <button
                                  type="button"
                                  onClick={() =>
                                    copyText(
                                      `email-${c.id}`,
                                      c.email!,
                                      "Copied email.",
                                    )
                                  }
                                  className="text-zinc-500 hover:text-zinc-200 cursor-pointer shrink-0"
                                  title="Copy email"
                                >
                                  {copiedKey === `email-${c.id}` ? (
                                    <Check className="w-3 h-3 text-emerald-400" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                </button>
                              </div>
                            )}
                            {c.phone && (
                              <div className="flex items-center gap-2">
                                <Phone className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                                <a
                                  href={`tel:${c.phone}`}
                                  className="hover:text-amber-300"
                                >
                                  {c.phone}
                                </a>
                              </div>
                            )}
                            {c.social_handle && (
                              <div className="flex items-center gap-2 min-w-0">
                                <Sparkles className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                                {/^https?:\/\//i.test(c.social_handle) ? (
                                  <a
                                    href={c.social_handle}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="hover:text-amber-300 truncate inline-flex items-center gap-1"
                                  >
                                    {c.social_handle}
                                    <ExternalLink className="w-3 h-3 shrink-0" />
                                  </a>
                                ) : (
                                  <span className="truncate text-zinc-300">
                                    {c.social_handle}
                                  </span>
                                )}
                              </div>
                            )}
                            {c.website && (
                              <div className="flex items-center gap-2 min-w-0">
                                <Globe className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                                <a
                                  href={normalizeExternalUrl(c.website)}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="hover:text-amber-300 truncate inline-flex items-center gap-1"
                                >
                                  {c.website}
                                  <ExternalLink className="w-3 h-3 shrink-0" />
                                </a>
                              </div>
                            )}
                          </div>

                          {c.notes && (
                            <p className="text-xs text-zinc-400 bg-zinc-950/60 border border-zinc-800/80 rounded-lg p-2.5 whitespace-pre-line line-clamp-3">
                              {c.notes}
                            </p>
                          )}
                        </div>

                        {/* Footer Actions */}
                        <div className="pt-2.5 border-t border-zinc-800 flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 text-[11px] text-zinc-500">
                            {c.preferred_contact_method && (
                              <span>
                                Prefers:{" "}
                                <strong className="text-zinc-300">
                                  {CONTACT_METHOD_OPTIONS.find(
                                    (m) =>
                                      m.value === c.preferred_contact_method,
                                  )?.label || c.preferred_contact_method}
                                </strong>
                              </span>
                            )}
                            {c.outreach_count > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300 font-mono text-[10px]">
                                {c.outreach_count} pitch
                                {c.outreach_count === 1 ? "" : "es"}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                openCreateOutreachModal({ contact: c })
                              }
                              className="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 text-amber-300 rounded text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                            >
                              <Send className="w-3 h-3" /> Pitch
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditContactModal(c)}
                              className="p-1.5 rounded text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
                              title="Edit contact"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteContact(c)}
                              className="p-1.5 rounded text-zinc-400 hover:text-rose-400 hover:bg-zinc-800 cursor-pointer"
                              title="Delete contact"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ================= TAB 2: REGIONAL SCENE & BILL BUILDER ================= */}
          {tab === "scene" && (
            <div className="space-y-5">
              {/* Markets Quick-Select Strip */}
              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-zinc-100 flex items-center gap-2">
                      <Compass className="w-4 h-4 text-amber-400" />
                      Target Market & Regional Scene Finder
                    </h2>
                    <p className="text-xs text-zinc-400">
                      Pick a city/market to see local sister bands, promoters,
                      saved venues, and crew — then assemble a bill and kick off
                      booking outreach.
                    </p>
                  </div>
                  {activeBand.home_city && (
                    <button
                      type="button"
                      onClick={() => {
                        setSceneCity(activeBand.home_city || "");
                        setSceneState(activeBand.home_state || "");
                      }}
                      className="px-2.5 py-1.5 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-xs text-zinc-200 flex items-center gap-1.5 cursor-pointer"
                    >
                      <MapPin className="w-3.5 h-3.5 text-amber-400" />
                      Home:{" "}
                      {[activeBand.home_city, activeBand.home_state]
                        .filter(Boolean)
                        .join(", ")}
                    </button>
                  )}
                </div>

                {(summary?.markets || []).length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSceneCity("");
                        setSceneState("");
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs border transition-colors cursor-pointer ${
                        !sceneCity && !sceneState
                          ? "bg-amber-500/15 border-amber-500/40 text-amber-300 font-medium"
                          : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      All Markets
                    </button>
                    {(summary?.markets || []).map((m) => {
                      const isSelected =
                        sceneCity.toLowerCase() === m.city.toLowerCase() &&
                        (sceneState || "").toLowerCase() ===
                          (m.state || "").toLowerCase();
                      return (
                        <button
                          key={m.label}
                          type="button"
                          onClick={() => selectMarket(m)}
                          className={`px-3 py-1.5 rounded-lg text-xs border transition-colors cursor-pointer flex items-center gap-2 ${
                            isSelected
                              ? "bg-amber-500/15 border-amber-500/40 text-amber-300 font-medium"
                              : "bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-700"
                          }`}
                        >
                          <span>{m.label}</span>
                          <span className="text-[10px] font-mono text-zinc-400">
                            {m.sister_band_count}B · {m.promoter_count}P ·{" "}
                            {m.venue_count}V
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Manual City / State / Genre Filter Inputs */}
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 pt-1">
                  <input
                    value={sceneCity}
                    onChange={(e) => setSceneCity(e.target.value)}
                    placeholder="City (e.g. Richmond)"
                    className="px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-xs text-zinc-100"
                  />
                  <input
                    value={sceneState}
                    onChange={(e) => setSceneState(e.target.value)}
                    placeholder="State / Region (e.g. VA)"
                    className="px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-xs text-zinc-100"
                  />
                  <input
                    value={sceneGenre}
                    onChange={(e) => setSceneGenre(e.target.value)}
                    list="rolodex-genre-list"
                    placeholder="Genre (e.g. Punk, Shoegaze)"
                    className="px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-xs text-zinc-100"
                  />
                  <datalist id="rolodex-genre-list">
                    {(summary?.genres || []).map((g) => (
                      <option key={g} value={g} />
                    ))}
                  </datalist>
                  <input
                    value={sceneSearch}
                    onChange={(e) => setSceneSearch(e.target.value)}
                    placeholder="Keyword / draw / notes..."
                    className="px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-xs text-zinc-100"
                  />
                </div>
              </div>

              {/* Interactive Bill-Building Tray */}
              <div className="bg-amber-500/5 border border-amber-500/25 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                      <Music2 className="w-3.5 h-3.5" />
                      Bill Builder Workbench
                      {sceneCity && (
                        <span className="font-mono text-zinc-300 normal-case">
                          — {[sceneCity, sceneState].filter(Boolean).join(", ")}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Select local sister bands, a target venue, or a promoter
                      below to assemble a multi-band bill pitch.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="date"
                      value={billTargetDate}
                      onChange={(e) => setBillTargetDate(e.target.value)}
                      className="px-2.5 py-1.5 bg-zinc-950 border border-zinc-700 rounded-lg text-xs text-zinc-200"
                      title="Target Show Date"
                    />
                    <button
                      type="button"
                      onClick={handleCopyBillPitch}
                      disabled={
                        selectedBillBands.length === 0 &&
                        !billVenue &&
                        !billPromoter
                      }
                      className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-zinc-100 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedKey === "bill-pitch" ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-amber-400" />
                      )}
                      Copy Bill Pitch
                    </button>
                    <button
                      type="button"
                      onClick={handleCreateOutreachFromBill}
                      disabled={
                        selectedBillBands.length === 0 &&
                        !billVenue &&
                        !billPromoter &&
                        !sceneCity
                      }
                      className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-zinc-950 font-semibold rounded-lg text-xs flex items-center gap-1.5 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Create Outreach Pitch
                    </button>
                  </div>
                </div>

                {/* Selected Items Pills */}
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-700 text-zinc-200 font-medium">
                    1. {activeBand.name} (Us)
                  </span>
                  {selectedBillBands.map((b, idx) => (
                    <span
                      key={b.id}
                      className="px-2.5 py-1 rounded-lg bg-violet-500/15 border border-violet-500/30 text-violet-200 inline-flex items-center gap-1.5"
                    >
                      <span>
                        {idx + 2}. {b.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleBandOnBill(b.id)}
                        className="hover:text-white cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                  {billVenue && (
                    <span className="px-2.5 py-1 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-200 inline-flex items-center gap-1.5">
                      <Building2 className="w-3 h-3" />
                      Venue: {billVenue.name}
                      <button
                        type="button"
                        onClick={() => setBillVenue(null)}
                        className="hover:text-white cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  )}
                  {billPromoter && (
                    <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-200 inline-flex items-center gap-1.5">
                      <Users className="w-3 h-3" />
                      Contact: {billPromoter.name}
                      <button
                        type="button"
                        onClick={() => setBillPromoter(null)}
                        className="hover:text-white cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  )}
                  {(selectedBillBands.length > 0 ||
                    billVenue ||
                    billPromoter) && (
                    <button
                      type="button"
                      onClick={() => {
                        setBillBandIds([]);
                        setBillVenue(null);
                        setBillPromoter(null);
                        setBillTargetDate("");
                      }}
                      className="text-zinc-400 hover:text-zinc-200 text-[11px] underline ml-1 cursor-pointer"
                    >
                      Clear bill
                    </button>
                  )}
                </div>
              </div>

              {/* 3-Column Scene Breakdown */}
              {!sceneResult ? (
                <div className="py-8 text-center text-xs text-zinc-400">
                  Scanning regional scene...
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  {/* Column 1: Sister Bands */}
                  <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-violet-300">
                        Sister Bands ({sceneResult?.sister_bands.length ?? 0})
                      </h3>
                      <button
                        type="button"
                        onClick={() =>
                          openCreateContactModal({
                            contact_type: "sister_band",
                            city: sceneCity,
                            state: sceneState,
                          })
                        }
                        className="text-[11px] text-amber-400 hover:text-amber-300 flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" /> Add Band
                      </button>
                    </div>

                    {(sceneResult?.sister_bands || []).length === 0 ? (
                      <p className="text-xs text-zinc-500 py-4 text-center">
                        No sister bands found for this market/genre yet.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {sceneResult!.sister_bands.map((sb) => {
                          const onBill = billBandIds.includes(sb.id);
                          return (
                            <div
                              key={sb.id}
                              className={`p-3 rounded-lg border transition-colors ${
                                onBill
                                  ? "bg-violet-500/10 border-violet-500/40"
                                  : "bg-zinc-950/70 border-zinc-800"
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="font-semibold text-xs text-zinc-100 truncate">
                                    {sb.name}
                                  </div>
                                  <div className="text-[11px] text-zinc-400">
                                    {[sb.city, sb.state]
                                      .filter(Boolean)
                                      .join(", ") || "No city"}
                                    {sb.draw_estimate
                                      ? ` • Draw: ${sb.draw_estimate}`
                                      : ""}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => toggleBandOnBill(sb.id)}
                                  className={`px-2 py-1 rounded text-[11px] font-medium shrink-0 cursor-pointer ${
                                    onBill
                                      ? "bg-violet-500 text-zinc-950"
                                      : "bg-zinc-800 hover:bg-zinc-700 text-zinc-200"
                                  }`}
                                >
                                  {onBill ? "On Bill ✓" : "+ Bill"}
                                </button>
                              </div>
                              {sb.genre && (
                                <div className="flex flex-wrap gap-1 mt-1.5">
                                  {splitGenres(sb.genre).map((g) => (
                                    <span
                                      key={g}
                                      className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300"
                                    >
                                      {g}
                                    </span>
                                  ))}
                                </div>
                              )}
                              {(sb.email || sb.social_handle) && (
                                <div className="text-[11px] text-zinc-400 mt-1.5 truncate">
                                  {sb.social_handle || sb.email}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Column 2: Promoters, Talent Buyers & Saved Venues */}
                  <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300">
                        Venues & Promoters (
                        {(sceneResult?.promoters_and_buyers.length ?? 0) +
                          (sceneResult?.venues.length ?? 0)}
                        )
                      </h3>
                      <button
                        type="button"
                        onClick={() =>
                          openCreateContactModal({
                            contact_type: "promoter",
                            city: sceneCity,
                            state: sceneState,
                          })
                        }
                        className="text-[11px] text-amber-400 hover:text-amber-300 flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" /> Add Promoter
                      </button>
                    </div>

                    {(sceneResult?.promoters_and_buyers.length ?? 0) === 0 &&
                    (sceneResult?.venues.length ?? 0) === 0 ? (
                      <p className="text-xs text-zinc-500 py-4 text-center">
                        No promoters, talent buyers, or saved venues in this
                        market yet.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {(sceneResult?.promoters_and_buyers || []).map((p) => {
                          const selected = billPromoter?.id === p.id;
                          return (
                            <div
                              key={p.id}
                              className={`p-3 rounded-lg border ${
                                selected
                                  ? "bg-amber-500/10 border-amber-500/40"
                                  : "bg-zinc-950/70 border-zinc-800"
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="font-semibold text-xs text-zinc-100 truncate">
                                    {p.name}
                                  </div>
                                  <div className="text-[11px] text-zinc-400 truncate">
                                    {CONTACT_TYPE_META[p.contact_type].shortLabel}
                                    {p.organization
                                      ? ` • ${p.organization}`
                                      : p.venue_name
                                        ? ` • ${p.venue_name}`
                                        : ""}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setBillPromoter(selected ? null : p)
                                  }
                                  className={`px-2 py-1 rounded text-[11px] font-medium shrink-0 cursor-pointer ${
                                    selected
                                      ? "bg-amber-500 text-zinc-950"
                                      : "bg-zinc-800 hover:bg-zinc-700 text-zinc-200"
                                  }`}
                                >
                                  {selected ? "Selected ✓" : "Target"}
                                </button>
                              </div>
                              {(p.email || p.social_handle) && (
                                <div className="text-[11px] text-zinc-400 mt-1 truncate">
                                  {p.email || p.social_handle}
                                </div>
                              )}
                            </div>
                          );
                        })}

                        {(sceneResult?.venues || []).map((v) => {
                          const selected = billVenue?.id === v.id;
                          return (
                            <div
                              key={v.id}
                              className={`p-3 rounded-lg border ${
                                selected
                                  ? "bg-sky-500/10 border-sky-500/40"
                                  : "bg-zinc-950/70 border-zinc-800"
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="font-semibold text-xs text-zinc-100 flex items-center gap-1.5 truncate">
                                    <Building2 className="w-3 h-3 text-sky-400 shrink-0" />
                                    <span className="truncate">{v.name}</span>
                                  </div>
                                  <div className="text-[11px] text-zinc-400">
                                    Saved Venue •{" "}
                                    {[v.city, v.state]
                                      .filter(Boolean)
                                      .join(", ")}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setBillVenue(selected ? null : v)
                                  }
                                  className={`px-2 py-1 rounded text-[11px] font-medium shrink-0 cursor-pointer ${
                                    selected
                                      ? "bg-sky-400 text-zinc-950"
                                      : "bg-zinc-800 hover:bg-zinc-700 text-zinc-200"
                                  }`}
                                >
                                  {selected ? "Selected ✓" : "Venue"}
                                </button>
                              </div>
                              {v.booking_contact && (
                                <div className="text-[11px] text-zinc-400 mt-1 truncate">
                                  Booking: {v.booking_contact}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Column 3: Local Crew, Press & Active Market Outreach */}
                  <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-sky-300">
                      Crew, Press & Market Pitches (
                      {(sceneResult?.crew_and_press.length ?? 0) +
                        (sceneResult?.other_contacts.length ?? 0)}
                      )
                    </h3>

                    {(sceneResult?.crew_and_press.length ?? 0) === 0 &&
                    (sceneResult?.other_contacts.length ?? 0) === 0 ? (
                      <p className="text-xs text-zinc-500 py-2">
                        No sound engineers, photographers, or press contacts in
                        this market yet.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {[
                          ...(sceneResult?.crew_and_press || []),
                          ...(sceneResult?.other_contacts || []),
                        ].map((c) => (
                          <div
                            key={c.id}
                            className="p-2.5 rounded-lg bg-zinc-950/70 border border-zinc-800 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-zinc-100 truncate">
                                {c.name}
                              </div>
                              <div className="text-[11px] text-zinc-400 truncate">
                                {CONTACT_TYPE_META[c.contact_type].shortLabel}
                                {c.email
                                  ? ` • ${c.email}`
                                  : c.social_handle
                                    ? ` • ${c.social_handle}`
                                    : ""}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                openCreateOutreachModal({ contact: c })
                              }
                              className="px-2 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded text-[11px] shrink-0 cursor-pointer"
                            >
                              Pitch
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {(sceneResult?.outreach.length ?? 0) > 0 && (
                      <div className="pt-3 border-t border-zinc-800 space-y-2">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                          Outreach in This Market (
                          {sceneResult!.outreach.length})
                        </div>
                        {sceneResult!.outreach.map((o) => (
                          <div
                            key={o.id}
                            className="p-2.5 rounded-lg bg-zinc-950 border border-zinc-800 space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-medium text-zinc-200 truncate">
                                {o.title}
                              </span>
                              <span
                                className={`text-[10px] px-1.5 py-0.5 rounded shrink-0 ${OUTREACH_STATUS_META[o.status].badgeClass}`}
                              >
                                {OUTREACH_STATUS_META[o.status].label}
                              </span>
                            </div>
                            <div className="text-[11px] text-zinc-400">
                              {[o.contact_name, o.venue_name, o.target_date]
                                .filter(Boolean)
                                .join(" • ")}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ================= TAB 3: OUTREACH TRACKER ================= */}
          {tab === "outreach" && (
            <div className="space-y-4">
              {/* Status Pipeline Pills & Filters */}
              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setOutreachStatusFilter("")}
                    className={`px-3 py-1.5 rounded-lg text-xs border cursor-pointer ${
                      outreachStatusFilter === ""
                        ? "bg-amber-500/15 border-amber-500/40 text-amber-300 font-medium"
                        : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    All ({outreachList.length})
                  </button>
                  {OUTREACH_STATUS_ORDER.map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() =>
                        setOutreachStatusFilter((prev) =>
                          prev === st ? "" : st,
                        )
                      }
                      className={`px-3 py-1.5 rounded-lg text-xs border cursor-pointer ${
                        outreachStatusFilter === st
                          ? OUTREACH_STATUS_META[st].badgeClass
                          : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {OUTREACH_STATUS_META[st].label} (
                      {summary?.outreach_by_status?.[st] ?? 0})
                    </button>
                  ))}

                  <button
                    type="button"
                    onClick={() => setOverdueOnly((prev) => !prev)}
                    className={`ml-auto px-3 py-1.5 rounded-lg text-xs border flex items-center gap-1.5 cursor-pointer ${
                      overdueOnly
                        ? "bg-amber-500/20 border-amber-500/40 text-amber-300 font-medium"
                        : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    <AlertCircle className="w-3.5 h-3.5" />
                    Follow-ups Due ({summary?.overdue_follow_ups ?? 0})
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="relative sm:col-span-2">
                    <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      value={outreachSearch}
                      onChange={(e) => setOutreachSearch(e.target.value)}
                      placeholder="Search pitches, venues, contacts, cities, notes..."
                      className="w-full pl-9 pr-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-xs text-zinc-100 placeholder-zinc-500"
                    />
                  </div>
                  <select
                    value={outreachCityFilter}
                    onChange={(e) => setOutreachCityFilter(e.target.value)}
                    className="px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-xs text-zinc-200"
                  >
                    <option value="">All Target Cities</option>
                    {(summary?.markets || []).map((m) => (
                      <option key={m.label} value={m.label}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {filteredOutreach.length === 0 ? (
                <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-10 text-center space-y-3">
                  <Send className="w-8 h-8 text-zinc-600 mx-auto" />
                  <div className="text-sm font-medium text-zinc-200">
                    {outreachList.length === 0
                      ? "No booking outreach logged yet"
                      : "No outreach entries match these filters"}
                  </div>
                  <p className="text-xs text-zinc-400 max-w-md mx-auto">
                    Track booking pitches from Not Contacted to Confirmed, link
                    them to venues, contacts, or calendar holds, and set
                    follow-up reminders.
                  </p>
                  {outreachList.length === 0 && (
                    <button
                      type="button"
                      onClick={() => openCreateOutreachModal()}
                      className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold rounded-lg text-xs inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" /> Log First Pitch
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredOutreach.map((item) => {
                    const overdue = isFollowUpOverdue(item);
                    const statusMeta = OUTREACH_STATUS_META[item.status];
                    const cityLabel = [item.target_city, item.target_state]
                      .filter(Boolean)
                      .join(", ");

                    return (
                      <div
                        key={item.id}
                        className={`bg-zinc-900 border rounded-xl p-4 space-y-3 ${
                          overdue
                            ? "border-amber-500/50"
                            : "border-zinc-800 hover:border-zinc-700"
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="font-bold text-sm text-zinc-100">
                                {item.title}
                              </h3>
                              <span
                                className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded ${statusMeta.badgeClass}`}
                              >
                                {statusMeta.label}
                              </span>
                              {overdue && (
                                <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30 flex items-center gap-1">
                                  <Clock className="w-3 h-3" /> Follow-up Due
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
                              {cityLabel && (
                                <span className="inline-flex items-center gap-1">
                                  <MapPin className="w-3.5 h-3.5 text-amber-400" />
                                  {cityLabel}
                                </span>
                              )}
                              {item.venue_name && (
                                <span className="inline-flex items-center gap-1">
                                  <Building2 className="w-3.5 h-3.5 text-sky-400" />
                                  {item.venue_name}
                                </span>
                              )}
                              {item.contact_name && (
                                <span className="inline-flex items-center gap-1">
                                  <Users className="w-3.5 h-3.5 text-zinc-500" />
                                  {item.contact_name}
                                  {item.contact_email && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        copyText(
                                          `o-email-${item.id}`,
                                          item.contact_email!,
                                          "Copied contact email.",
                                        )
                                      }
                                      className="text-zinc-500 hover:text-amber-300 cursor-pointer ml-0.5"
                                      title={`Copy ${item.contact_email}`}
                                    >
                                      {copiedKey === `o-email-${item.id}` ? (
                                        <Check className="w-3 h-3 text-emerald-400" />
                                      ) : (
                                        <Copy className="w-3 h-3" />
                                      )}
                                    </button>
                                  )}
                                </span>
                              )}
                              {item.target_date && (
                                <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                                  <Calendar className="w-3.5 h-3.5 text-zinc-500" />
                                  Target: {item.target_date}
                                </span>
                              )}
                              {item.event_title && (
                                <span className="inline-flex items-center gap-1 text-emerald-300">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Gig: {item.event_title}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Quick status select + edit/delete */}
                          <div className="flex items-center gap-1.5">
                            <select
                              aria-label={`Change status for ${item.title}`}
                              value={item.status}
                              onChange={(e) =>
                                handleQuickOutreachStatus(
                                  item,
                                  e.target.value as OutreachStatus,
                                )
                              }
                              className="px-2.5 py-1.5 bg-zinc-950 border border-zinc-700 rounded-lg text-xs text-zinc-200 cursor-pointer"
                            >
                              {OUTREACH_STATUS_ORDER.map((st) => (
                                <option key={st} value={st}>
                                  {OUTREACH_STATUS_META[st].label}
                                </option>
                              ))}
                            </select>

                            {statusMeta.nextStatus && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleQuickOutreachStatus(
                                    item,
                                    statusMeta.nextStatus!,
                                  )
                                }
                                className="px-2.5 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-amber-300 rounded-lg text-xs font-medium cursor-pointer"
                                title={`Advance to ${OUTREACH_STATUS_META[statusMeta.nextStatus].label}`}
                              >
                                → {OUTREACH_STATUS_META[statusMeta.nextStatus].label}
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => openEditOutreachModal(item)}
                              className="p-1.5 rounded text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
                              title="Edit outreach"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteOutreach(item)}
                              className="p-1.5 rounded text-zinc-400 hover:text-rose-400 hover:bg-zinc-800 cursor-pointer"
                              title="Delete outreach"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {item.notes && (
                          <p className="text-xs text-zinc-300 bg-zinc-950/60 border border-zinc-800/80 rounded-lg p-2.5 whitespace-pre-line">
                            {item.notes}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-zinc-500 pt-1 border-t border-zinc-800/80">
                          {item.owner_display_name && (
                            <span>
                              Point person:{" "}
                              <strong className="text-zinc-300">
                                {item.owner_display_name}
                              </strong>
                            </span>
                          )}
                          {item.channel && (
                            <span>
                              Channel:{" "}
                              <strong className="text-zinc-300">
                                {CONTACT_METHOD_OPTIONS.find(
                                  (m) => m.value === item.channel,
                                )?.label || item.channel}
                              </strong>
                            </span>
                          )}
                          {item.last_contacted_at && (
                            <span className="font-mono">
                              Last contacted: {item.last_contacted_at}
                            </span>
                          )}
                          {item.follow_up_date && (
                            <span
                              className={`font-mono ${overdue ? "text-amber-300 font-semibold" : ""}`}
                            >
                              Follow up: {item.follow_up_date}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* ================= CONTACT MODAL ================= */}
      {contactModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveContact}
            className="w-full max-w-xl bg-zinc-900 border border-zinc-700 rounded-xl p-6 space-y-4 my-auto max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-zinc-100">
                {editingContact ? "Edit Rolodex Contact" : "Add Rolodex Contact"}
              </h2>
              <button
                type="button"
                onClick={() => setContactModalOpen(false)}
                className="p-1 text-zinc-400 hover:text-zinc-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {contactFormErr && (
              <div className="p-2.5 bg-red-500/10 border border-red-500/30 text-red-300 text-xs rounded-lg">
                {contactFormErr}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                  Name / Band Name *
                </label>
                <input
                  required
                  value={cName}
                  onChange={(e) => setCName(e.target.value)}
                  placeholder="e.g. Alex Rivera or The Static Kids"
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm text-zinc-100"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                  Contact Type *
                </label>
                <select
                  value={cType}
                  onChange={(e) =>
                    setCType(e.target.value as RolodexContactType)
                  }
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm text-zinc-100"
                >
                  {CONTACT_TYPE_ORDER.map((t) => (
                    <option key={t} value={t}>
                      {CONTACT_TYPE_META[t].label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                  Organization / Collective / Venue
                </label>
                <input
                  value={cOrg}
                  onChange={(e) => setCOrg(e.target.value)}
                  placeholder="e.g. DIY House Collective, Subterranean"
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm text-zinc-100"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                  Link Saved Venue (Optional)
                </label>
                <select
                  value={cVenueId}
                  onChange={(e) =>
                    handleVenueSelectionInContactForm(e.target.value)
                  }
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm text-zinc-100"
                >
                  <option value="">None</option>
                  {venues.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                      {v.city ? ` (${v.city})` : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                  City
                </label>
                <input
                  value={cCity}
                  onChange={(e) => setCCity(e.target.value)}
                  placeholder="Richmond"
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm text-zinc-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                  State / Region
                </label>
                <input
                  value={cState}
                  onChange={(e) => setCState(e.target.value)}
                  placeholder="VA"
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm text-zinc-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                  Genre Tags
                </label>
                <input
                  value={cGenre}
                  onChange={(e) => setCGenre(e.target.value)}
                  placeholder="Punk, Post-Punk, Indie"
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm text-zinc-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                  Email
                </label>
                <input
                  type="email"
                  value={cEmail}
                  onChange={(e) => setCEmail(e.target.value)}
                  placeholder="booking@example.com"
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm text-zinc-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                  Phone
                </label>
                <input
                  value={cPhone}
                  onChange={(e) => setCPhone(e.target.value)}
                  placeholder="555-0199"
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm text-zinc-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                  Social Handle / Bandcamp
                </label>
                <input
                  value={cSocial}
                  onChange={(e) => setCSocial(e.target.value)}
                  placeholder="@bandhandle or band.bandcamp.com"
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm text-zinc-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                  Website
                </label>
                <input
                  value={cWebsite}
                  onChange={(e) => setCWebsite(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm text-zinc-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                  Preferred Contact Method
                </label>
                <select
                  value={cMethod}
                  onChange={(e) =>
                    setCMethod(e.target.value as ContactMethod | "")
                  }
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm text-zinc-100"
                >
                  <option value="">Not specified</option>
                  {CONTACT_METHOD_OPTIONS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                  Draw / Room Estimate
                </label>
                <input
                  value={cDraw}
                  onChange={(e) => setCDraw(e.target.value)}
                  placeholder="e.g. 50-80 local, 200 cap"
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm text-zinc-100"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                Private Band Notes
              </label>
              <textarea
                rows={3}
                value={cNotes}
                onChange={(e) => setCNotes(e.target.value)}
                placeholder="Backline sharing, typical guarantee, best time to pitch, past shows played together..."
                className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm text-zinc-100"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={cFavorite}
                onChange={(e) => setCFavorite(e.target.checked)}
                className="accent-amber-500"
              />
              Pin as a favorite go-to contact
            </label>

            <div className="flex justify-end gap-2 pt-2 border-t border-zinc-800">
              <button
                type="button"
                onClick={() => setContactModalOpen(false)}
                className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-lg text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingContact}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-semibold rounded-lg text-xs cursor-pointer"
              >
                {savingContact
                  ? "Saving..."
                  : editingContact
                    ? "Save Changes"
                    : "Add Contact"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ================= OUTREACH MODAL ================= */}
      {outreachModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveOutreach}
            className="w-full max-w-xl bg-zinc-900 border border-zinc-700 rounded-xl p-6 space-y-4 my-auto max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-zinc-100">
                {editingOutreach
                  ? "Edit Booking Outreach"
                  : "Log Booking Outreach"}
              </h2>
              <button
                type="button"
                onClick={() => setOutreachModalOpen(false)}
                className="p-1 text-zinc-400 hover:text-zinc-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {outreachFormErr && (
              <div className="p-2.5 bg-red-500/10 border border-red-500/30 text-red-300 text-xs rounded-lg">
                {outreachFormErr}
              </div>
            )}

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                Pitch Title *
              </label>
              <input
                required
                value={oTitle}
                onChange={(e) => setOTitle(e.target.value)}
                placeholder="e.g. Fall Weekend Run — Richmond Friday Pitch"
                className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm text-zinc-100"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                  Status
                </label>
                <select
                  value={oStatus}
                  onChange={(e) => setOStatus(e.target.value as OutreachStatus)}
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm text-zinc-100"
                >
                  {OUTREACH_STATUS_ORDER.map((st) => (
                    <option key={st} value={st}>
                      {OUTREACH_STATUS_META[st].label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                  Channel
                </label>
                <select
                  value={oChannel}
                  onChange={(e) =>
                    setOChannel(e.target.value as ContactMethod | "")
                  }
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm text-zinc-100"
                >
                  <option value="">Not specified</option>
                  {CONTACT_METHOD_OPTIONS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                  Rolodex Contact
                </label>
                <select
                  value={oContactId}
                  onChange={(e) =>
                    handleContactChangeInOutreachForm(e.target.value)
                  }
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm text-zinc-100"
                >
                  <option value="">None / Cold Outreach</option>
                  {contacts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({CONTACT_TYPE_META[c.contact_type].shortLabel})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                  Target Venue
                </label>
                <select
                  value={oVenueId}
                  onChange={(e) =>
                    handleVenueChangeInOutreachForm(e.target.value)
                  }
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm text-zinc-100"
                >
                  <option value="">None</option>
                  {venues.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                      {v.city ? ` (${v.city})` : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                  Target City
                </label>
                <input
                  value={oCity}
                  onChange={(e) => setOCity(e.target.value)}
                  placeholder="Richmond"
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm text-zinc-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                  Target State
                </label>
                <input
                  value={oState}
                  onChange={(e) => setOState(e.target.value)}
                  placeholder="VA"
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm text-zinc-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                  Target Show Date
                </label>
                <input
                  type="date"
                  value={oTargetDate}
                  onChange={(e) => setOTargetDate(e.target.value)}
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm text-zinc-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                  Last Contacted
                </label>
                <input
                  type="date"
                  value={oLastContacted}
                  onChange={(e) => setOLastContacted(e.target.value)}
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm text-zinc-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                  Follow-Up Date
                </label>
                <input
                  type="date"
                  value={oFollowUpDate}
                  onChange={(e) => setOFollowUpDate(e.target.value)}
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm text-zinc-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                  Point Person
                </label>
                <select
                  value={oOwnerId}
                  onChange={(e) => setOOwnerId(e.target.value)}
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm text-zinc-100"
                >
                  <option value="">Unassigned</option>
                  {members.map((m) => (
                    <option key={m.user_id} value={m.user_id}>
                      {m.display_name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                Link Calendar Hold / Confirmed Gig (Optional)
              </label>
              <select
                value={oEventId}
                onChange={(e) => setOEventId(e.target.value)}
                className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm text-zinc-100"
              >
                <option value="">None</option>
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title} ({ev.start_at_utc.slice(0, 10)} • {ev.status})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                Pitch & Bill Notes
              </label>
              <textarea
                rows={4}
                value={oNotes}
                onChange={(e) => setONotes(e.target.value)}
                placeholder="Proposed bill, guarantee/door deal, replies, hold details..."
                className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm text-zinc-100"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-zinc-800">
              <button
                type="button"
                onClick={() => setOutreachModalOpen(false)}
                className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-lg text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingOutreach}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-semibold rounded-lg text-xs cursor-pointer"
              >
                {savingOutreach
                  ? "Saving..."
                  : editingOutreach
                    ? "Save Changes"
                    : "Save Outreach"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default RolodexPage;
