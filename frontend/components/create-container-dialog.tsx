"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { TextField } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { PlusIcon } from "@/components/icons";

interface Props {
  open: boolean;
  onClose: () => void;
  onCreated?: () => void;
  initialImage?: string;
  suggestions?: string[];
}

export function CreateContainerDialog({ open, onClose, onCreated, initialImage = "", suggestions = [] }: Props) {
  const toast = useToast();
  const [image, setImage] = useState(initialImage);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Reset the form each time the dialog opens (adjust state during render).
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setImage(initialImage);
      setError(null);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const name = image.trim();
    if (!name) {
      setError("Enter an image name, e.g. nginx:latest");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.createContainer(name);
      toast.success(`Container created from ${name}. Start it from the list.`);
      onCreated?.();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Create container"
      description="Creates a new container from a local image. It starts in the Created state."
    >
      <form onSubmit={submit} noValidate>
        <TextField
          id="create-image"
          label="Image"
          placeholder="nginx:latest"
          value={image}
          onChange={(e) => setImage(e.target.value)}
          list="create-image-suggestions"
          autoComplete="off"
          autoFocus
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "create-image-error" : undefined}
          hint={error ? undefined : "The image must exist locally. Pull it from the Images page first."}
        />
        <datalist id="create-image-suggestions">
          {suggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
        {error && (
          <p id="create-image-error" role="alert" className="mt-1.5 text-xs text-destructive">
            {error}
          </p>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={busy} icon={<PlusIcon />}>
            Create container
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
