import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";
import { isWixConfigured } from "./client";
import { submitWixForm } from "./form-submissions";

export const enquiryOptions = [
  { label: "Bespoke enquiry", value: "Bespoke Enquiry" },
  { label: "I have a question and would love you to contact me", value: "Please Contact Me" },
] as const;

const studioFormId = "812d9a26-54a4-4f06-81ce-87c0a6314de8";
const fields = ["name", "email", "phone", "enquiryType", "vision"] as const;
type Enquiry = Record<(typeof fields)[number] | "piece", string>;
type FieldTargets = Omit<Enquiry, "piece"> & { piece?: string };

export class EnquiryUnavailableError extends Error {}
export class InvalidEnquiryPhoneError extends Error {}

function fieldTargets(formId: string): FieldTargets {
  const configured = import.meta.env["VITE_WIX_ENQUIRY_FIELD_TARGETS"] as string | undefined;
  if (!configured && formId === studioFormId) {
    return {
      name: "name",
      email: "email_1139",
      phone: "phone_b88d",
      enquiryType: "inquiry_type",
      vision: "tell_us_your_story",
    };
  }
  try {
    const targets = JSON.parse(configured ?? "null") as Partial<FieldTargets> | null;
    const keys = fields.map((field) => targets?.[field]);
    if (targets?.piece !== undefined) keys.push(targets.piece);
    if (keys.every((key) => typeof key === "string" && key.trim() === key && key.length > 0) && new Set(keys).size === keys.length) {
      return targets as FieldTargets;
    }
  } catch {
    // Invalid public configuration makes the form unavailable.
  }
  throw new EnquiryUnavailableError();
}

export async function sendEnquiry(enquiry: Enquiry, phoneCountry: CountryCode) {
  const formId = (import.meta.env["VITE_WIX_ENQUIRY_FORM_ID"] as string | undefined)?.trim() ?? studioFormId;
  if (!isWixConfigured() || !formId) throw new EnquiryUnavailableError();

  const targets = fieldTargets(formId);
  let phone: string | undefined;
  if (enquiry.phone) {
    const number = parsePhoneNumberFromString(enquiry.phone.replace(/^00/, "+"), {
      defaultCountry: phoneCountry,
      extract: false,
    });
    if (!number?.isPossible() || number.ext) throw new InvalidEnquiryPhoneError();
    phone = number.number;
  }

  const option = enquiryOptions.find(({ value }) => value === enquiry.enquiryType);
  const values = {
    ...enquiry,
    phone,
    enquiryType: formId === studioFormId ? option?.value : option?.label,
    vision: enquiry.piece && !targets.piece
      ? [`Artwork: ${enquiry.piece}`, enquiry.vision].filter(Boolean).join("\n\n")
      : enquiry.vision,
  };
  const submissions: Record<string, string> = {};
  for (const field of fields) {
    const value = values[field];
    if (value) submissions[targets[field]] = value;
  }
  if (targets.piece && enquiry.piece) submissions[targets.piece] = enquiry.piece;

  return submitWixForm(formId, submissions);
}
