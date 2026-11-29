import { useRef, useState } from "react";
import * as countryFlags from "country-flag-icons/react/3x2";
import { getCountries, getCountryCallingCode, type CountryCode } from "libphonenumber-js";
import { Check, ChevronDown } from "lucide-react";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
const phoneCountries = getCountries()
  .map((code) => ({ code, name: regionNames.of(code) ?? code, callingCode: getCountryCallingCode(code) }))
  .sort((first, second) => first.name.localeCompare(second.name, "en"));

interface EnquiryPhoneFieldProps {
  country: CountryCode;
  onCountryChange: (country: CountryCode) => void;
  invalid: boolean;
}

export function EnquiryPhoneField({ country, onCountryChange, invalid }: EnquiryPhoneFieldProps) {
  const [open, setOpen] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const CountryFlag = countryFlags[country];

  function scrollToSelectedCountry() {
    requestAnimationFrame(() => {
      const list = listRef.current;
      const selected = list?.querySelector<HTMLElement>('[data-current="true"]');
      if (!list || !selected) return;
      list.scrollTop = selected.offsetTop - (list.clientHeight - selected.offsetHeight) / 2;
    });
  }

  return (
    <div className="sm:col-span-2">
      <label htmlFor="enquiry-phone" className="block text-[10px] uppercase tracking-[.16em] text-muted-foreground">
        Phone Number
      </label>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverAnchor asChild>
          <div className="relative mt-2 md:mt-3">
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label={`Phone country code: ${regionNames.of(country)} (+${getCountryCallingCode(country)})`}
                className="group absolute inset-y-px left-px z-10 flex w-14 cursor-pointer items-center justify-center gap-1.5 outline-none hover:bg-primary/10 focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-primary data-[state=open]:bg-primary/10 disabled:cursor-default"
              >
                <CountryFlag aria-hidden="true" className="w-5 shrink-0" />
                <ChevronDown aria-hidden="true" className="size-3 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" />
              </button>
            </PopoverTrigger>
            <input
              id="enquiry-phone"
              name="phone"
              type="tel"
              autoComplete="tel"
              aria-invalid={invalid || undefined}
              className="input-art block pl-16 max-sm:text-base"
              placeholder={country === "US" ? "(813) 555-0100" : undefined}
            />
          </div>
        </PopoverAnchor>
        <PopoverContent
          aria-label="Choose phone country code"
          align="start"
          sideOffset={0}
          collisionPadding={12}
          onOpenAutoFocus={scrollToSelectedCountry}
          className="w-[min(21rem,var(--radix-popover-trigger-width))] max-w-[var(--radix-popover-content-available-width)] rounded-none border-primary/35 p-0 shadow-xl shadow-black/30"
        >
          <Command label="Search countries or dialing codes" defaultValue={country} className="rounded-none">
            <div className="border-b border-border p-3 [&_[cmdk-input-wrapper]]:border [&_[cmdk-input-wrapper]]:border-border [&_[cmdk-input-wrapper]]:bg-background/60 [&_[cmdk-input-wrapper]:focus-within]:border-primary">
              <CommandInput placeholder="Search" className="max-sm:text-base" />
            </div>
            <CommandList ref={listRef} className="relative max-h-[min(15rem,max(4rem,calc(var(--radix-popover-content-available-height)_-_4.25rem)))] overscroll-contain [scrollbar-color:var(--primary)_transparent]">
              <CommandEmpty className="text-muted-foreground">No countries found.</CommandEmpty>
              {phoneCountries.map(({ code, name, callingCode }) => {
                const Flag = countryFlags[code];
                const current = country === code;
                return (
                  <CommandItem
                    key={code}
                    value={code}
                    keywords={[name, `+${callingCode}`, callingCode]}
                    aria-current={current || undefined}
                    data-current={current || undefined}
                    onSelect={() => {
                      onCountryChange(code);
                      setOpen(false);
                    }}
                    className="min-h-11 cursor-pointer gap-3 rounded-none px-4 py-2.5 data-[current=true]:bg-primary/15 data-[current=true]:text-accent data-[selected=true]:bg-primary/20 data-[selected=true]:text-accent"
                  >
                    <Flag aria-hidden="true" className="!h-auto !w-5" />
                    <span>{name} <span className="whitespace-nowrap text-accent">+{callingCode}</span></span>
                    {current && <Check aria-hidden="true" className="ml-auto text-primary" />}
                  </CommandItem>
                );
              })}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}
