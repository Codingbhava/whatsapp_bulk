"use client";

import { ReactNode, useEffect, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import {
  ImageIcon,
  Link as LinkIcon,
  Pencil,
  Plus,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  RadioGroup,
  RadioGroupItem,
} from "@/components/ui/radio-group";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api, ApiError, downloadFile } from "@/lib/api";
import { useFetch } from "@/lib/hooks/use-fetch";
import type {
  Campaign,
  CampaignMedia,
  CampaignMode,
  Device,
  MediaType,
} from "@/lib/types";

const MODES: { value: CampaignMode; label: string; description: string }[] = [
  {
    value: "common_message",
    label: "Common message",
    description: "Same text for everyone — simplest.",
  },
  {
    value: "common_message_media",
    label: "Common message + media",
    description: "Same text + same media for everyone.",
  },
  {
    value: "individual_message",
    label: "Individual messages (from Excel)",
    description: "Per-row message column. Optional common media.",
  },
];

const schema = z
  .object({
    name: z.string().min(1, "Name is required"),
    description: z.string().optional(),
    mode: z.enum(["common_message", "common_message_media", "individual_message"]),
    deviceIds: z.array(z.string()).min(1, "Pick at least one device"),
    commonMessage: z.string().optional(),
    includeMedia: z.boolean().optional(),
    mediaType: z.enum(["image", "video", "document", "audio"]).optional(),
    mediaSource: z.enum(["url", "upload"]).optional(),
    mediaUrl: z.string().optional(),
    mediaFilename: z.string().optional(),
    mediaLocalPath: z.string().optional(),
    mediaMimetype: z.string().optional(),
    mediaCaption: z.string().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.mode === "common_message" && !v.commonMessage?.trim()) {
      ctx.addIssue({
        path: ["commonMessage"],
        code: z.ZodIssueCode.custom,
        message: "Message is required",
      });
    }
    if (v.mode === "common_message_media") {
      if (!v.commonMessage?.trim()) {
        ctx.addIssue({
          path: ["commonMessage"],
          code: z.ZodIssueCode.custom,
          message: "Message is required",
        });
      }
      if (!v.mediaUrl && !v.mediaLocalPath) {
        ctx.addIssue({
          path: ["mediaUrl"],
          code: z.ZodIssueCode.custom,
          message: "Provide a media URL or upload a file",
        });
      }
    }
    if (v.mode === "individual_message" && v.includeMedia) {
      if (!v.mediaUrl && !v.mediaLocalPath) {
        ctx.addIssue({
          path: ["mediaUrl"],
          code: z.ZodIssueCode.custom,
          message: "Provide a media URL or upload a file",
        });
      }
    }
  });

type FormValues = z.infer<typeof schema>;

function campaignToValues(c: Campaign): FormValues {
  const m = c.media;
  return {
    name: c.name,
    description: c.description ?? "",
    mode: c.mode,
    deviceIds: c.deviceIds ?? [],
    commonMessage: c.commonMessage ?? "",
    includeMedia: !!m,
    mediaType: (m?.type ?? "image") as MediaType,
    mediaSource: (m?.source ?? "upload") as "url" | "upload",
    mediaUrl: m?.url,
    mediaFilename: m?.filename,
    mediaLocalPath: m?.localPath,
    mediaMimetype: m?.mimetype,
    mediaCaption: m?.caption,
  };
}

export type CampaignDialogProps = {
  /** Existing campaign → edit mode. Omit to create a new one. */
  campaign?: Campaign;
  /** Custom trigger element; omit for the default "+ New campaign" button. */
  trigger?: ReactNode;
  /** Controlled open state (optional). */
  open?: boolean;
  onOpenChange?: (next: boolean) => void;
  /** Fired after a successful create. */
  onCreated?: (c: Campaign) => void;
  /** Fired after a successful edit. */
  onUpdated?: (c: Campaign) => void;
};

export function CampaignFormDialog({
  campaign,
  trigger,
  open: openProp,
  onOpenChange,
  onCreated,
  onUpdated,
}: CampaignDialogProps) {
  const isEdit = !!campaign;
  const router = useRouter();
  const [internalOpen, setInternalOpen] = useState(false);
  const open = openProp ?? internalOpen;
  const setOpen = (next: boolean) => {
    setInternalOpen(next);
    onOpenChange?.(next);
  };

  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const devices = useFetch<Device[]>(open ? "/devices" : null);

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: campaign
      ? campaignToValues(campaign)
      : {
          name: "",
          description: "",
          mode: "common_message",
          deviceIds: [],
          commonMessage: "",
          includeMedia: false,
          mediaType: "image",
          mediaSource: "upload",
        },
  });

  // Re-seed the form when the campaign prop changes (e.g. opening edit for a
  // different campaign), or when the dialog is opened fresh.
  useEffect(() => {
    if (!open) return;
    if (campaign) {
      form.reset(campaignToValues(campaign));
    } else {
      form.reset({
        name: "",
        description: "",
        mode: "common_message",
        deviceIds: [],
        commonMessage: "",
        includeMedia: false,
        mediaType: "image",
        mediaSource: "upload",
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, campaign?._id]);

  const mode = form.watch("mode");
  const includeMedia = form.watch("includeMedia");

  useEffect(() => {
    if (mode === "common_message") {
      form.setValue("includeMedia", false);
    } else if (mode === "common_message_media") {
      form.setValue("includeMedia", true);
    }
  }, [mode, form]);

  const showMediaSection =
    mode === "common_message_media" ||
    (mode === "individual_message" && includeMedia);

  async function handleUpload(file: File) {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await api<{
        filename: string;
        mimetype: string;
        url: string;
        localPath: string;
      }>("/media/upload", { method: "POST", body: fd });
      form.setValue("mediaFilename", res.filename);
      form.setValue("mediaLocalPath", res.localPath);
      form.setValue("mediaMimetype", res.mimetype);
      form.setValue("mediaUrl", res.url);
      toast.success(`Uploaded ${res.filename}`);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  async function onSubmit(values: FormValues) {
    setSubmitting(true);
    try {
      const media: CampaignMedia | undefined = showMediaSection
        ? {
            type: (values.mediaType ?? "image") as MediaType,
            source: (values.mediaSource ?? "upload") as "url" | "upload",
            url: values.mediaUrl || undefined,
            filename: values.mediaFilename || undefined,
            localPath: values.mediaLocalPath || undefined,
            mimetype: values.mediaMimetype || undefined,
            caption: values.mediaCaption || undefined,
          }
        : undefined;

      if (isEdit && campaign) {
        // Backend update DTO does not accept "mode" — campaign mode is frozen
        // after creation to keep target rows and runner logic consistent.
        const patch = {
          name: values.name.trim(),
          description: values.description?.trim() || undefined,
          deviceIds: values.deviceIds,
          commonMessage: values.commonMessage?.trim() || undefined,
          media,
        };
        const c = await api<Campaign>(`/campaigns/${campaign._id}`, {
          method: "PATCH",
          body: patch,
        });
        toast.success("Campaign updated");
        setOpen(false);
        onUpdated?.(c);
      } else {
        const payload = {
          name: values.name.trim(),
          description: values.description?.trim(),
          mode: values.mode,
          deviceIds: values.deviceIds,
          commonMessage: values.commonMessage?.trim() || undefined,
          media,
        };
        const c = await api<Campaign>("/campaigns", {
          method: "POST",
          body: payload,
        });
        toast.success("Campaign created");
        form.reset();
        setOpen(false);
        onCreated?.(c);
        router.push(`/campaigns/${c._id}`);
      }
    } catch (e) {
      toast.error(
        e instanceof ApiError ? e.message : isEdit ? "Update failed" : "Create failed",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger ? (
        <DialogTrigger asChild>{trigger}</DialogTrigger>
      ) : !isEdit ? (
        <DialogTrigger asChild>
          <Button>
            <Plus className="size-4" /> New campaign
          </Button>
        </DialogTrigger>
      ) : null}
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {isEdit ? "Edit campaign" : "Create campaign"}
          </DialogTitle>
          <DialogDescription>
            {isEdit
              ? "Update name, devices, message, or media. Mode is fixed after creation. Pause the campaign first if it's running."
              : "Pick a mode, assign devices, and configure the message. Targets are added in the next step (manually or via Excel)."}
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="max-h-[70vh] space-y-5 overflow-y-auto pr-1"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="name">Name</Label>
              <Input
                id="name"
                placeholder="Diwali offer — batch 1"
                {...form.register("name")}
              />
              {form.formState.errors.name && (
                <p className="text-xs text-destructive">
                  {form.formState.errors.name.message}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label>Devices</Label>
              <Controller
                control={form.control}
                name="deviceIds"
                render={({ field }) => (
                  <div className="max-h-32 space-y-2 overflow-y-auto rounded-md border bg-card/40 p-3">
                    {devices.data?.length ? (
                      devices.data.map((d) => {
                        const checked = field.value?.includes(d._id);
                        return (
                          <label
                            key={d._id}
                            className="flex cursor-pointer items-center gap-2 text-sm"
                          >
                            <Checkbox
                              checked={checked}
                              onCheckedChange={(c) => {
                                const next = c
                                  ? [...(field.value ?? []), d._id]
                                  : (field.value ?? []).filter((x) => x !== d._id);
                                field.onChange(next);
                              }}
                            />
                            <span className="truncate">{d.name}</span>
                            <span className="ml-auto text-xs text-muted-foreground">
                              {d.status}
                            </span>
                          </label>
                        );
                      })
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        No devices — add one in Devices first.
                      </p>
                    )}
                  </div>
                )}
              />
              {form.formState.errors.deviceIds && (
                <p className="text-xs text-destructive">
                  {form.formState.errors.deviceIds.message}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="description">Description (optional)</Label>
            <Input
              id="description"
              placeholder="Internal notes"
              {...form.register("description")}
            />
          </div>

          <div className="space-y-2">
            <Label>Mode</Label>
            <Controller
              control={form.control}
              name="mode"
              render={({ field }) => (
                <RadioGroup
                  value={field.value}
                  onValueChange={isEdit ? () => {} : field.onChange}
                  className="grid gap-2 sm:grid-cols-3"
                >
                  {MODES.map((m) => {
                    const selected = field.value === m.value;
                    const disabled = isEdit && !selected;
                    return (
                      <label
                        key={m.value}
                        className={`flex flex-col gap-1 rounded-lg border p-3 transition ${
                          selected
                            ? "border-primary bg-primary/5"
                            : "hover:bg-accent/40"
                        } ${disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}
                      >
                        <div className="flex items-center gap-2">
                          <RadioGroupItem
                            value={m.value}
                            id={m.value}
                            disabled={disabled}
                          />
                          <span className="text-sm font-medium">{m.label}</span>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {m.description}
                        </p>
                      </label>
                    );
                  })}
                </RadioGroup>
              )}
            />
            {isEdit && (
              <p className="text-[11px] text-muted-foreground">
                Mode is fixed after creation. Create a new campaign to change it.
              </p>
            )}
          </div>

          {(mode === "common_message" ||
            mode === "common_message_media" ||
            mode === "individual_message") && (
            <div className="space-y-2">
              <Label htmlFor="commonMessage">
                {mode === "individual_message"
                  ? "Fallback message (optional)"
                  : "Message"}
              </Label>
              <Textarea
                id="commonMessage"
                rows={4}
                placeholder={
                  mode === "individual_message"
                    ? "Used only if a row is missing a message column"
                    : "Hi there! Your order is ready…"
                }
                {...form.register("commonMessage")}
              />
              {form.formState.errors.commonMessage && (
                <p className="text-xs text-destructive">
                  {form.formState.errors.commonMessage.message}
                </p>
              )}
            </div>
          )}

          {mode === "individual_message" && (
            <Controller
              control={form.control}
              name="includeMedia"
              render={({ field }) => (
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <Checkbox
                    checked={!!field.value}
                    onCheckedChange={(v) => field.onChange(!!v)}
                  />
                  Also attach common media to every message
                </label>
              )}
            />
          )}

          {showMediaSection && (
            <div className="rounded-lg border p-4">
              <div className="mb-3 flex items-center gap-2 text-sm font-medium">
                <ImageIcon className="size-4 text-primary" />
                Media
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-2">
                  <Label>Type</Label>
                  <Controller
                    control={form.control}
                    name="mediaType"
                    render={({ field }) => (
                      <Select
                        value={field.value ?? "image"}
                        onValueChange={field.onChange}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="image">Image</SelectItem>
                          <SelectItem value="video">Video</SelectItem>
                          <SelectItem value="document">Document</SelectItem>
                          <SelectItem value="audio">Audio</SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Controller
                    control={form.control}
                    name="mediaSource"
                    render={({ field }) => (
                      <Tabs
                        value={field.value ?? "upload"}
                        onValueChange={(v) => field.onChange(v as "url" | "upload")}
                      >
                        <TabsList className="w-full">
                          <TabsTrigger value="upload" className="flex-1">
                            <Upload className="size-3" /> Upload
                          </TabsTrigger>
                          <TabsTrigger value="url" className="flex-1">
                            <LinkIcon className="size-3" /> URL
                          </TabsTrigger>
                        </TabsList>
                        <TabsContent value="upload" className="mt-3">
                          <input
                            type="file"
                            disabled={uploading}
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handleUpload(f);
                            }}
                            className="block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-2 file:text-primary-foreground hover:file:bg-primary/90"
                          />
                          {form.watch("mediaFilename") && (
                            <p className="mt-2 truncate text-xs text-muted-foreground">
                              {form.watch("mediaFilename")}
                            </p>
                          )}
                        </TabsContent>
                        <TabsContent value="url" className="mt-3">
                          <Input
                            placeholder="https://example.com/file.jpg"
                            {...form.register("mediaUrl")}
                          />
                        </TabsContent>
                      </Tabs>
                    )}
                  />
                </div>
              </div>
              <div className="mt-3 space-y-2">
                <Label htmlFor="mediaCaption">Caption (optional)</Label>
                <Input
                  id="mediaCaption"
                  placeholder="If empty, the message text is used as the caption."
                  {...form.register("mediaCaption")}
                />
              </div>
              {form.formState.errors.mediaUrl && (
                <p className="mt-2 text-xs text-destructive">
                  {form.formState.errors.mediaUrl.message}
                </p>
              )}
            </div>
          )}

          {mode === "individual_message" && (
            <div className="rounded-lg border border-dashed bg-muted/40 p-4 text-xs text-muted-foreground">
              <p className="mb-2 font-medium text-foreground">Excel template</p>
              <p>
                Use the template (columns:{" "}
                <code className="rounded bg-background px-1">phoneNumber</code>,{" "}
                <code className="rounded bg-background px-1">name</code>,{" "}
                <code className="rounded bg-background px-1">message</code>) to import
                rows after creating the campaign.
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="mt-3"
                onClick={() =>
                  downloadFile("/excel/template", "targets-template.xlsx")
                }
              >
                Download template
              </Button>
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setOpen(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting
                ? isEdit
                  ? "Saving…"
                  : "Creating…"
                : isEdit
                  ? "Save changes"
                  : "Create campaign"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Back-compat wrapper — used by the campaigns list "+ New campaign" button. */
export function CreateCampaignDialog(props: {
  onCreated?: (c: Campaign) => void;
}) {
  return <CampaignFormDialog onCreated={props.onCreated} />;
}

/** Convenience wrapper used by the campaign detail page. */
export function EditCampaignDialog({
  campaign,
  disabled,
  onUpdated,
}: {
  campaign: Campaign;
  disabled?: boolean;
  onUpdated?: (c: Campaign) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <CampaignFormDialog
      campaign={campaign}
      open={open}
      onOpenChange={setOpen}
      onUpdated={onUpdated}
      trigger={
        <Button variant="outline" disabled={disabled}>
          <Pencil className="size-4" /> Edit
        </Button>
      }
    />
  );
}
