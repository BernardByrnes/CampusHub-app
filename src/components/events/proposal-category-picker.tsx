"use client";

import type { EventCategory } from "@/domain/events/student-event-proposal";
import { CategoryPicker, categoryValue } from "@/components/ui/campus-print-v2/controls";
import { categoryArtKey } from "@/components/ui/campus-print-v2/static";

export type ProposalCategorySelection = Readonly<{ id: EventCategory | null; custom: string }>;

/** The editor and server keep the existing canonical category and field names. */
export function ProposalCategoryPicker({ value, onChange, disabled = false }: {
  value: ProposalCategorySelection;
  onChange: (next: ProposalCategorySelection) => void;
  disabled?: boolean;
}) {
  return <CategoryPicker name="category" customName="customCategory" required disabled={disabled}
    value={{ id: value.id && categoryArtKey(value.id), custom: value.custom }}
    onChange={({ id, custom }) => onChange({ id: id && categoryValue(id), custom })} />;
}
