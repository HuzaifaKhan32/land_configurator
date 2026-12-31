'use client';

import { memo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  CreditCard,
  ExternalLink,
  Info,
  MapPin,
  MessageCircle,
  Trees,
  X,
} from 'lucide-react';
import {
  ESTATE_ABOUT,
  ESTATE_LAND_SPECS,
  PAYMENT_PLAN_TIERS,
  PLACE_SHORTCUTS,
  buildGeneralWhatsAppUrl,
} from '@/data/estateInfo';
import { GOOGLE_MAPS_URL } from '@/data/plots';
import type { InfoPanelTab } from '@/types/plot';

interface EstateInfoPanelProps {
  activeTab: InfoPanelTab;
  onSelectTab: (tab: InfoPanelTab) => void;
  onFocusPlace: (placeId: string) => void;
  onClose: () => void;
}

const INNER_TABS: Array<{ id: InfoPanelTab; label: string; icon: typeof Info }> = [
  { id: 'about', label: 'About', icon: Info },
  { id: 'land', label: 'About Land', icon: Trees },
  { id: 'payment', label: 'Payment', icon: CreditCard },
  { id: 'places', label: 'Places', icon: Compass },
];

export const EstateInfoPanel = memo(function EstateInfoPanel({
  activeTab,
  onSelectTab,
  onFocusPlace,
  onClose,
}: EstateInfoPanelProps) {
  const [isMobileExpanded, setIsMobileExpanded] = useState(true);

  const panelTitle =
    activeTab === 'about'
      ? 'About Project'
      : activeTab === 'land'
        ? 'About Land'
        : activeTab === 'payment'
          ? 'Payment Plan'
          : 'Explore Places';

  const whatsAppTopic =
    activeTab === 'payment'
      ? 'the Payment Plan & current plot rates'
      : activeTab === 'land'
        ? 'plot dimensions & land availability'
        : 'booking & site visits';

  return (
    <aside
      aria-label="Estate information"
      className="animate-plot-detail-fade-in pointer-events-auto fixed bottom-[calc(env(safe-area-inset-bottom)+0.75rem)] left-3 right-3 z-30 opacity-0 md:bottom-4 md:left-auto md:right-4 md:top-[132px] md:w-[336px] lg:bottom-5 lg:right-5 lg:top-[104px] lg:w-[368px]"
    >
      <div
        className={`flex flex-col overflow-hidden rounded-2xl border border-[#f6e3b0]/80 bg-gradient-to-br from-[#faecc4]/[0.95] via-[#efd58c]/[0.94] to-[#d9b259]/[0.95] text-[#111111] shadow-[0_18px_46px_rgba(92,66,18,0.28),inset_0_1px_0_rgba(255,252,240,0.85)] max-sm:backdrop-blur-none sm:backdrop-blur-md transition-all duration-300 ease-out md:h-full md:max-h-none ${
          isMobileExpanded ? 'max-h-[76dvh]' : 'max-h-[112px]'
        }`}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#8a6518]/15 px-4 pb-2.5 pt-3 sm:px-5 md:pt-4">
          <div className="min-w-0">
            <h2 className="type-section-heading truncate text-[1.5rem] text-[#111111] md:text-[1.7rem]">
              {panelTitle}
            </h2>
            <p className="mt-0.5 truncate text-[11px] font-medium text-[#4a3712]">
              Al Jannat Farmhouse Discovery
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsMobileExpanded((prev) => !prev)}
              aria-label={isMobileExpanded ? 'Collapse panel' : 'Expand panel'}
              className="rounded-full border border-[#f6e3b0]/80 bg-gradient-to-br from-[#fffef2]/[0.82] via-[#fef9c3]/[0.78] to-[#f3dc9b]/[0.82] p-2 text-[#111111] transition hover:from-[#fffef2] hover:to-[#fde68a] md:hidden"
            >
              {isMobileExpanded ? (
                <ChevronDown className="h-4 w-4" />
              ) : (
                <ChevronUp className="h-4 w-4" />
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close information panel"
              className="rounded-full border border-[#f6e3b0]/80 bg-gradient-to-br from-[#fffef2]/[0.82] via-[#fef9c3]/[0.78] to-[#f3dc9b]/[0.82] p-2 text-[#111111] transition hover:from-[#fffef2] hover:to-[#fde68a]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Camera-Focusing Inner Tabs */}
        <div
          role="tablist"
          aria-label="Estate info sections"
          className="grid grid-cols-4 gap-1 border-b border-[#8a6518]/15 bg-[#fffef2]/[0.42] p-1.5"
        >
          {INNER_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => {
                  setIsMobileExpanded(true);
                  onSelectTab(tab.id);
                }}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 py-1.5 text-[10px] font-bold transition-all duration-150 ${
                  isActive
                    ? 'bg-gradient-to-br from-[#fffef2] via-[#fef9c3] to-[#fde68a] text-[#111111] ring-1 ring-white/90 shadow-sm'
                    : 'text-[#3b2c0c] hover:bg-[#fffef2]/55'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Body */}
        <div
          className={`custom-scrollbar flex-1 space-y-3.5 overflow-y-auto px-4 py-3.5 sm:px-5 ${
            isMobileExpanded ? 'block' : 'hidden md:block'
          }`}
        >
          {activeTab === 'about' && (
            <>
              <div className="rounded-xl border border-[#8a6518]/15 bg-[#fffef2]/[0.68] p-3.5">
                <h3 className="font-display text-[1.2rem] font-normal leading-snug tracking-[0.015em] text-[#111111]">
                  {ESTATE_ABOUT.tagline}
                </h3>
                <p className="type-body mt-1.5 text-[12.5px] text-[#241b09]">
                  {ESTATE_ABOUT.description}
                </p>
              </div>

              <div className="space-y-2">
                <h4 className="type-label text-[10.5px] text-[#4a3712]">
                  Key Features &amp; Amenities
                </h4>
                {ESTATE_ABOUT.highlights.map((item) => (
                  <div
                    key={item.title}
                    className="rounded-xl border border-[#8a6518]/15 bg-[#fffef2]/[0.62] px-3 py-2.5"
                  >
                    <div className="text-xs font-bold text-[#111111]">{item.title}</div>
                    <p className="type-body mt-0.5 text-[11.5px] text-[#3b2c0c]">
                      {item.detail}
                    </p>
                  </div>
                ))}
              </div>

              <a
                href={GOOGLE_MAPS_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-2 rounded-xl border border-[#8a6518]/15 bg-[#fffef2]/[0.68] px-3.5 py-2.5 text-xs transition hover:bg-[#fffef2]/[0.9]"
              >
                <span className="flex min-w-0 items-center gap-2 font-medium text-[#241b09]">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-[#111111]" />
                  <span className="truncate">{ESTATE_ABOUT.location}</span>
                </span>
                <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-[#111111]">
                  Map
                  <ExternalLink className="h-3 w-3" />
                </span>
              </a>
            </>
          )}

          {activeTab === 'land' && (
            <>
              <div className="grid grid-cols-2 gap-2">
                {ESTATE_LAND_SPECS.stats.map((st) => (
                  <div
                    key={st.label}
                    className="rounded-xl border border-[#8a6518]/15 bg-[#fffef2]/[0.68] px-3 py-2.5 text-center"
                  >
                    <div className="type-label text-[10px] text-[#4a3712]">
                      {st.label}
                    </div>
                    <div className="type-technical mt-0.5 text-base font-bold text-[#111111]">
                      {st.value}
                    </div>
                  </div>
                ))}
              </div>

              <p className="type-body text-[11.5px] font-medium text-[#3b2c0c]">
                {ESTATE_LAND_SPECS.summary}
              </p>

              <div className="space-y-2">
                <h4 className="type-label text-[10.5px] text-[#4a3712]">
                  Plot Categories
                </h4>
                {ESTATE_LAND_SPECS.categories.map((cat) => (
                  <div
                    key={cat.name}
                    className="rounded-xl border border-[#8a6518]/15 bg-[#fffef2]/[0.64] p-3"
                  >
                    <div className="font-display text-[1.05rem] font-normal tracking-[0.015em] text-[#111111]">
                      {cat.name}
                    </div>
                    <div className="type-technical mt-1 text-[11px] font-semibold text-[#3b2c0c]">
                      {cat.area}
                    </div>
                    <div className="type-technical text-[11px] font-medium text-[#4a3712]">
                      Dimensions: {cat.dimensions}
                    </div>
                    <p className="type-body mt-1 text-[11px] text-[#4a3712]">{cat.note}</p>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-[#8a6518]/15 bg-[#fffef2]/[0.64] p-3">
                <h4 className="type-label mb-1.5 text-[10.5px] text-[#4a3712]">
                  Road Widths
                </h4>
                <div className="space-y-1">
                  {ESTATE_LAND_SPECS.roads.map((road) => (
                    <div
                      key={road.name}
                      className="flex items-center justify-between text-[11.5px]"
                    >
                      <span className="font-medium text-[#3b2c0c]">{road.name}</span>
                      <span className="type-technical font-bold text-[#111111]">{road.width}</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {activeTab === 'payment' && (
            <>
              <div className="type-body rounded-xl border border-[#8a6518]/15 bg-[#fffef2]/[0.68] p-3 text-[11.5px] text-[#3b2c0c]">
                Flexible installment options are available across all farmhouse and agriculture
                parcels. Contact our sales team on WhatsApp for the latest official price sheet.
              </div>

              <div className="space-y-2.5">
                {PAYMENT_PLAN_TIERS.map((tier) => (
                  <div
                    key={tier.id}
                    className="rounded-xl border border-[#8a6518]/15 bg-[#fffef2]/[0.68] p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-display text-[1.05rem] font-normal tracking-[0.015em] text-[#111111]">
                          {tier.name}
                        </div>
                        <div className="type-technical mt-0.5 text-[11px] font-medium text-[#4a3712]">
                          {tier.size}
                        </div>
                      </div>
                      <span className="type-technical shrink-0 rounded-full border border-[#8a6518]/15 bg-[#fef9c3]/80 px-2 py-0.5 text-[10px] font-bold text-[#111111]">
                        {tier.dimensions}
                      </span>
                    </div>

                    <div className="mt-2.5 space-y-1 border-t border-[#8a6518]/12 pt-2 text-[11.5px]">
                      <div className="flex justify-between gap-2">
                        <span className="text-[#4a3712]">Booking</span>
                        <span className="font-bold text-[#111111]">{tier.booking}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-[#4a3712]">Confirmation</span>
                        <span className="font-bold text-[#111111]">{tier.downPayment}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-[#4a3712]">Schedule</span>
                        <span className="text-right font-semibold text-[#111111]">
                          {tier.installments}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-[#4a3712]">Possession</span>
                        <span className="text-right font-medium text-[#241b09]">
                          {tier.possession}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {activeTab === 'places' && (
            <div className="space-y-2">
              <p className="text-[11.5px] font-medium text-[#3b2c0c]">
                Tap any place below to jump the 3D camera smoothly directly to it:
              </p>
              {PLACE_SHORTCUTS.map((place) => (
                <button
                  key={place.id}
                  type="button"
                  onClick={() => onFocusPlace(place.id)}
                  className="group flex w-full items-center justify-between gap-2 rounded-xl border border-[#8a6518]/15 bg-[#fffef2]/[0.66] px-3.5 py-2.5 text-left transition hover:bg-[#fffef2]/[0.95] active:scale-[0.99]"
                >
                  <div className="min-w-0">
                    <div className="font-display text-[1.05rem] font-normal tracking-[0.015em] text-[#111111]">
                      {place.title}
                    </div>
                    <div className="mt-0.5 text-[10.5px] font-medium text-[#4a3712]">
                      {place.subtitle}
                    </div>
                  </div>
                  <MapPin className="h-4 w-4 shrink-0 text-[#4a3712] transition-transform group-hover:scale-110 group-hover:text-[#111111]" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Footer CTA */}
        <div
          className={`border-t border-[#8a6518]/15 bg-[#fffef2]/[0.52] px-4 py-2.5 sm:px-5 md:py-3.5 ${
            isMobileExpanded ? 'block' : 'hidden md:block'
          }`}
        >
          <a
            href={buildGeneralWhatsAppUrl(whatsAppTopic)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex w-full items-center justify-center gap-2 rounded-full bg-[#111111] px-4 py-2 text-xs font-bold text-[#fef9c3] shadow-[0_6px_18px_rgba(36,27,9,0.28)] transition hover:bg-[#241d10] active:scale-[0.99] md:py-2.5 md:text-sm"
          >
            <MessageCircle className="h-4 w-4" />
            <span>
              {activeTab === 'payment'
                ? 'Request Official Price Sheet'
                : 'Inquire on WhatsApp'}
            </span>
          </a>
        </div>
      </div>
    </aside>
  );
});
