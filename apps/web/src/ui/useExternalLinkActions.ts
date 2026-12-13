import { useState } from "react";
import type {
  ExternalLinkItemView,
  ResolvedExternalLinkView,
} from "./ExternalLinksControl";

export interface UseExternalLinkActionsParams {
  rawLinks: readonly ExternalLinkItemView[];
  onSaveLinks?: (nextLinks: ExternalLinkItemView[]) => Promise<void> | void;
  resolveCandidateLink?: (url: string) => ResolvedExternalLinkView | null;
  onNotifySuccess?: (msg: string) => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function useExternalLinkActions({
  rawLinks,
  onSaveLinks,
  resolveCandidateLink,
  onNotifySuccess,
  open,
  onOpenChange,
}: UseExternalLinkActionsParams) {
  const [internalAddPopoverOpen, setInternalAddPopoverOpen] = useState(false);
  const addPopoverOpen = open ?? internalAddPopoverOpen;
  const setAddPopoverOpen = (next: boolean) => {
    if (onOpenChange) {
      onOpenChange(next);
    } else {
      setInternalAddPopoverOpen(next);
    }
  };
  const [newUrl, setNewUrl] = useState("");
  const [newLabel, setNewLabel] = useState("");
  const [saving, setSaving] = useState(false);

  const handleAddLink = async () => {
    const trimmedUrl = newUrl.trim();
    if (!trimmedUrl || !onSaveLinks) return;
    setSaving(true);
    try {
      const next: ExternalLinkItemView[] = [
        ...rawLinks,
        {
          id: `ext-${Date.now()}`,
          url: trimmedUrl,
          ...(newLabel.trim() ? { label: newLabel.trim() } : {}),
        },
      ];
      await onSaveLinks(next);
      setNewUrl("");
      setNewLabel("");
      setAddPopoverOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handlePasteSourceClick = async () => {
    let clipboardText = "";
    if (typeof navigator !== "undefined" && navigator.clipboard?.readText) {
      try {
        clipboardText = (await navigator.clipboard.readText()).trim();
      } catch {
        clipboardText = "";
      }
    }
    if (clipboardText && resolveCandidateLink && onSaveLinks) {
      const resolved = resolveCandidateLink(clipboardText);
      if (resolved) {
        setSaving(true);
        try {
          await onSaveLinks([
            ...rawLinks,
            { id: `ext-${Date.now()}`, url: clipboardText },
          ]);
          onNotifySuccess?.(`Added: ${resolved.displayLabel}`);
        } finally {
          setSaving(false);
        }
        return;
      }
      setNewUrl(clipboardText);
    }
    setAddPopoverOpen(true);
  };

  const handleRemoveLink = async (id: string) => {
    if (!onSaveLinks) return;
    setSaving(true);
    try {
      await onSaveLinks(rawLinks.filter((l) => l.id !== id));
    } finally {
      setSaving(false);
    }
  };

  return {
    addPopoverOpen,
    setAddPopoverOpen,
    newUrl,
    setNewUrl,
    newLabel,
    setNewLabel,
    saving,
    handleAddLink,
    handlePasteSourceClick,
    handleRemoveLink,
  };
}
