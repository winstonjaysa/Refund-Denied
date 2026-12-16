import React, { useState } from 'react';
import type { SpriteAtlas } from '../assets/spriteAtlasLoader';
import {
  type CustomReturnPayload,
  type SaveData,
  type UpgradeId,
  encodeCustomReturnUrl,
  exportSaveCode,
  importSaveCode,
} from '../core/saveManager';
import { getCorporateRank } from '../data/corporateLadder';
import { ITEM_CATALOG, REVEALABLE_ITEMS, type ReturnItemSpec } from '../data/itemCatalog';
import { UPGRADES_CATALOG, getUpgradeCost } from '../data/upgradesCatalog';
import { AnimatedItemCardVisual } from './AnimatedItemCardVisual';

type ClipboardTab = 'upgrades' | 'dex' | 'rules';

interface ClipboardPanelProps {
  atlas: SpriteAtlas;
  save: SaveData;
  onBuyUpgrade: (id: UpgradeId) => void;
  onImportSave: (data: SaveData) => void;
  onQueueCustomReturn: (payload: CustomReturnPayload) => void;
  onClose?: () => void;
}

export const ClipboardPanel: React.FC<ClipboardPanelProps> = ({
  atlas,
  save,
  onBuyUpgrade,
  onImportSave,
  onQueueCustomReturn,
  onClose,
}) => {
  const [tab, setTab] = useState<ClipboardTab>('upgrades');
  const [selectedItem, setSelectedItem] = useState<ReturnItemSpec | null>(null);
  const [saveInput, setSaveInput] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Custom Return URL creator state
  const [customItemId, setCustomItemId] = useState<string>(REVEALABLE_ITEMS[4]?.id ?? 'clay_brick');
  const [customCustomer, setCustomCustomer] = useState('Kevin from Accounting');
  const [customExcuse, setCustomExcuse] = useState('"Arrived slightly haunted. Full refund please."');

  const discoveredSet = new Set(save.discoveredItems);
  const goldSet = new Set(save.goldCollection ?? []);
  const discoveredCount = REVEALABLE_ITEMS.filter((i) => discoveredSet.has(i.id)).length;
  const corporate = getCorporateRank(save.lifetimeShreddedValue ?? 0);

  const handleCopySave = async () => {
    const code = exportSaveCode(save);
    try {
      await navigator.clipboard.writeText(code);
      setStatusMsg('Save code copied to clipboard.');
    } catch {
      setSaveInput(code);
      setStatusMsg('Save code placed in box below — copy manually.');
    }
  };

  const handleApplySave = () => {
    const parsed = importSaveCode(saveInput);
    if (!parsed) {
      setStatusMsg('Invalid save code.');
      return;
    }
    onImportSave(parsed);
    setSaveInput('');
    setStatusMsg('Save imported cleanly.');
  };

  const handleShareCustomReturn = async () => {
    const payload: CustomReturnPayload = {
      itemId: customItemId,
      customerName: customCustomer.trim() || 'Mystery Customer',
      excuse: customExcuse.trim() || '"No receipt, trust me."',
    };
    const url = encodeCustomReturnUrl(payload);
    try {
      await navigator.clipboard.writeText(url);
      setStatusMsg('Custom Return URL copied!');
    } catch {
      setStatusMsg('Queued directly onto your conveyor belt!');
    }
    onQueueCustomReturn(payload);
  };

  return (
    <div className="flex flex-col h-full rounded-xl bg-[#8A613E] p-2.5 comic-outline text-[#1E1B18] select-none">
      {/* Steel Clipboard Clamp Top Bar */}
      <div className="relative flex items-center justify-between px-2 pb-2">
        <div className="flex items-center gap-2">
          <span className="inline-block w-3 h-3 rounded-full bg-[#464C54] border-2 border-[#1E1B18]" />
          <span className="font-stamp text-lg text-[#F3EED9] tracking-wide drop-shadow-[0_2px_0_#1E1B18]">
            COUNTER CLIPBOARD
          </span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 rounded bg-[#2B2E33] text-[#F3EED9] font-receipt text-xs font-bold border-2 border-[#1E1B18] cursor-pointer"
          >
            CLOSE
          </button>
        )}
      </div>

      {/* Cream Thermal Paper Sheet */}
      <div className="flex-1 min-h-0 flex flex-col rounded-lg bg-[#F3EED9] border-[2.5px] border-[#1E1B18] overflow-hidden">
        {/* Segmented Clipboard Tabs */}
        <div className="grid grid-cols-3 border-b-2 border-[#1E1B18] bg-[#E5DEC3] shrink-0">
          {(
            [
              { id: 'upgrades', label: 'Contraptions' },
              { id: 'dex', label: `Dex ${discoveredCount}/${REVEALABLE_ITEMS.length}` },
              { id: 'rules', label: 'SOP & Tools' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`py-2 px-1 text-xs font-receipt font-extrabold whitespace-nowrap border-r last:border-r-0 border-[#1E1B18] transition-colors cursor-pointer ${
                tab === t.id
                  ? 'bg-[#F3EED9] text-[#1E1B18]'
                  : 'text-[#1E1B18]/65 hover:text-[#1E1B18]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Scrollable Sheet Content */}
        <div className="flex-1 min-h-0 overflow-y-auto clipboard-scroll p-3 space-y-2.5">
          {tab === 'upgrades' && (
            <>
              {/* Corporate Promotion Ladder Progress Card */}
              <div className="p-2.5 rounded-lg bg-[#2B2E33] text-[#F3EED9] border-2 border-[#1E1B18] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-receipt text-[9px] font-extrabold tracking-widest text-[#F5B700]">
                    RANK {corporate.current.level}/7 · CORPORATE LADDER
                  </span>
                  <span className="font-receipt text-[10px] font-bold text-[#F3EED9]/80">
                    ${(save.lifetimeShreddedValue ?? 0).toLocaleString()} SHREDDED
                  </span>
                </div>
                <div className="font-stamp text-base tracking-wide leading-tight">
                  {corporate.current.title}
                </div>
                <div className="font-receipt text-[10px] text-[#86EFAC]">
                  DESK UNLOCK: {corporate.current.perkSummary}
                </div>
                <div className="h-2 w-full bg-[#14161A] rounded-xs overflow-hidden border border-[#F3EED9]/30">
                  <div
                    className="h-full bg-[#F5B700] transition-all duration-300"
                    style={{ width: `${Math.round(corporate.progress * 100)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between font-receipt text-[9px] text-[#F3EED9]/70">
                  <span>
                    {corporate.next
                      ? `NEXT: ${corporate.next.title} ($${corporate.next.threshold.toLocaleString()})`
                      : 'MAX CORPORATE RANK ACHIEVED'}
                  </span>
                  <span>{Math.round(corporate.progress * 100)}%</span>
                </div>
              </div>

              <div className="flex items-center justify-between font-receipt text-[11px] font-bold text-[#1E1B18]/75 border-b border-dashed border-[#1E1B18]/30 pb-1.5">
                <span>DESK HARDWARE UPGRADES</span>
                <span>CASH: ${save.cash.toLocaleString()}</span>
              </div>

              {UPGRADES_CATALOG.map((u) => {
                const lvl = save.upgrades[u.id] ?? 0;
                const isMax = lvl >= u.maxLevel;
                const cost = getUpgradeCost(u, lvl);
                const canAfford = save.cash >= cost;
                const sprite = atlas.upgrades[u.id];

                return (
                  <div
                    key={u.id}
                    className="flex items-center gap-2.5 p-2 rounded-lg bg-[#EAE3CA] border-2 border-[#1E1B18]"
                  >
                    <img
                      src={sprite.dataUrl}
                      alt={u.name}
                      className="w-14 h-14 object-contain shrink-0 drop-shadow-[0_2px_0_rgba(30,27,24,0.22)]"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold text-sm truncate">{u.name}</span>
                        <span className="font-receipt text-[11px] font-extrabold shrink-0">
                          LV {lvl}/{u.maxLevel}
                        </span>
                      </div>
                      <p className="text-[11px] leading-snug text-[#1E1B18]/80 mt-0.5">
                        {u.tagline}
                      </p>
                      <div className="flex items-center justify-between gap-2 mt-1.5">
                        {/* Level pips */}
                        <div className="flex items-center gap-1">
                          {Array.from({ length: u.maxLevel }).map((_, i) => (
                            <span
                              key={i}
                              className={`w-3.5 h-1.5 border border-[#1E1B18] ${
                                i < lvl ? 'bg-[#22C55E]' : 'bg-[#1E1B18]/15'
                              }`}
                            />
                          ))}
                        </div>
                        <button
                          type="button"
                          disabled={isMax || !canAfford}
                          onClick={() => onBuyUpgrade(u.id)}
                          className={`px-2.5 py-1 rounded font-receipt text-[11px] font-extrabold border-2 border-[#1E1B18] whitespace-nowrap cursor-pointer stamp-press ${
                            isMax
                              ? 'bg-[#464C54] text-[#F3EED9] opacity-70 cursor-default'
                              : canAfford
                                ? 'bg-[#F5B700] hover:bg-[#FFC926] text-[#1E1B18]'
                                : 'bg-[#D6CEB4] text-[#1E1B18]/50 cursor-not-allowed'
                          }`}
                        >
                          {isMax ? 'MAXED' : `$${cost}`}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </>
          )}

          {tab === 'dex' && (
            <>
              <div className="flex items-center justify-between font-receipt text-[11px] font-bold text-[#1E1B18]/75 border-b border-dashed border-[#1E1B18]/30 pb-1.5">
                <span>FOUND {discoveredCount}/{REVEALABLE_ITEMS.length}</span>
                <span className="text-[#B45309]">GOLD LEGENDS {goldSet.size}/{REVEALABLE_ITEMS.length}</span>
              </div>

              {selectedItem && (
                <div className="p-2.5 rounded-lg bg-[#EAE3CA] border-2 border-[#1E1B18] flex items-center gap-3 animate-spring-pop">
                  <AnimatedItemCardVisual
                    atlas={atlas}
                    itemId={selectedItem.id}
                    sizeClass="w-16 h-16"
                    silhouetted={!(discoveredSet.has(selectedItem.id) || selectedItem.category === 'box')}
                  />
                  <div className="min-w-0 text-xs">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold truncate">
                        {discoveredSet.has(selectedItem.id) || selectedItem.category === 'box'
                          ? selectedItem.name
                          : 'Undiscovered Return'}
                      </span>
                      {goldSet.has(selectedItem.id) && (
                        <span className="shrink-0 px-1 py-0.5 bg-[#F5B700] text-[#1E1B18] border border-[#1E1B18] font-receipt text-[8px] font-extrabold">
                          GOLD
                        </span>
                      )}
                    </div>
                    <div className="font-receipt text-[10px] font-bold text-[#1E1B18]/75 mt-0.5">
                      {selectedItem.verdict === 'refund' ? 'REFUND (LEFT)' : 'SHRED (RIGHT)'} ·{' '}
                      {selectedItem.mass}kg · ${selectedItem.value}
                    </div>
                    <div className="font-receipt text-[11px] italic mt-1 leading-snug">
                      {discoveredSet.has(selectedItem.id) || selectedItem.category === 'box'
                        ? selectedItem.excuse
                        : 'Slice more parcels to catalog this item.'}
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-4 gap-1.5">
                {ITEM_CATALOG.map((item) => {
                  const seen = discoveredSet.has(item.id) || item.category === 'box';
                  const isGold = goldSet.has(item.id);
                  const active = selectedItem?.id === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedItem(item)}
                      className={`relative aspect-square p-1 rounded border-2 flex items-center justify-center cursor-pointer transition-transform hover:scale-105 ${
                        active
                          ? 'border-[#E63946] bg-[#FFF8E0]'
                          : isGold
                            ? 'border-[#D97706] bg-[#FEF08A]'
                            : 'border-[#1E1B18]/50 bg-[#EAE3CA]'
                      }`}
                      title={seen ? item.name : 'Undiscovered'}
                    >
                      <img
                        src={atlas.items[item.id].dataUrl}
                        alt={seen ? item.name : 'Undiscovered item'}
                        className={`w-full h-full object-contain ${
                          seen ? '' : 'brightness-0 opacity-25'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {tab === 'rules' && (
            <div className="space-y-3 text-xs">
              <div className="p-2.5 rounded-lg bg-[#EAE3CA] border-2 border-[#1E1B18] space-y-1.5">
                <div className="font-stamp text-base tracking-wide">SHIFT SOP MANUAL</div>
                <p className="leading-relaxed">
                  <strong>1. Slice every sealed parcel</strong> by swiping across it, tapping it, or pressing <span className="font-receipt font-bold">Space</span>.
                </p>
                <p className="leading-relaxed">
                  <strong>2. Legit, clean goods</strong> (toasters, hoodies, consoles, mugs, rings, geodes, cats, royal frogs, genie lamps) go LEFT into <strong className="text-[#15803D]">REFUND</strong>.
                </p>
                <p className="leading-relaxed">
                  <strong>3. Scams, broken junk &amp; cursed hazards</strong> (bricks, raccoons, hex-nut earbuds, chicken bones, dead trees, safes) go RIGHT into <strong className="text-[#B91C1C]">SHRED</strong>.
                </p>
                <p className="leading-relaxed">
                  <strong>4. Three strikes and you are fired.</strong> Hit the shift quota before time runs out to advance!
                </p>
              </div>

              {/* Custom Return URL Creator */}
              <div className="p-2.5 rounded-lg bg-[#EAE3CA] border-2 border-[#1E1B18] space-y-2">
                <div className="font-stamp text-sm tracking-wide">CUSTOM RETURN CREATOR</div>
                <select
                  value={customItemId}
                  onChange={(e) => setCustomItemId(e.target.value)}
                  className="w-full px-2 py-1.5 rounded bg-[#F3EED9] border-2 border-[#1E1B18] font-receipt text-[11px]"
                >
                  {REVEALABLE_ITEMS.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} ({item.verdict.toUpperCase()})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  maxLength={32}
                  value={customCustomer}
                  onChange={(e) => setCustomCustomer(e.target.value)}
                  placeholder="Customer name"
                  className="w-full px-2 py-1.5 rounded bg-[#F3EED9] border-2 border-[#1E1B18] font-receipt text-[11px]"
                />
                <input
                  type="text"
                  maxLength={90}
                  value={customExcuse}
                  onChange={(e) => setCustomExcuse(e.target.value)}
                  placeholder="Customer excuse slip"
                  className="w-full px-2 py-1.5 rounded bg-[#F3EED9] border-2 border-[#1E1B18] font-receipt text-[11px]"
                />
                <button
                  type="button"
                  onClick={handleShareCustomReturn}
                  className="w-full py-1.5 rounded bg-[#22C55E] hover:bg-[#34D36E] text-[#1E1B18] font-receipt text-[11px] font-extrabold border-2 border-[#1E1B18] cursor-pointer stamp-press"
                >
                  DROP ON BELT &amp; COPY SHARE URL
                </button>
              </div>

              {/* Portable Base64 Save Code Export/Import */}
              <div className="p-2.5 rounded-lg bg-[#EAE3CA] border-2 border-[#1E1B18] space-y-2">
                <div className="font-stamp text-sm tracking-wide">PORTABLE SAVE CODE</div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleCopySave}
                    className="flex-1 py-1.5 rounded bg-[#F5B700] text-[#1E1B18] font-receipt text-[11px] font-extrabold border-2 border-[#1E1B18] cursor-pointer stamp-press"
                  >
                    COPY SAVE
                  </button>
                  <button
                    type="button"
                    onClick={handleApplySave}
                    className="flex-1 py-1.5 rounded bg-[#2B2E33] text-[#F3EED9] font-receipt text-[11px] font-extrabold border-2 border-[#1E1B18] cursor-pointer stamp-press"
                  >
                    IMPORT SAVE
                  </button>
                </div>
                <input
                  type="text"
                  value={saveInput}
                  onChange={(e) => setSaveInput(e.target.value)}
                  placeholder="Paste Base64 save string..."
                  className="w-full px-2 py-1.5 rounded bg-[#F3EED9] border-2 border-[#1E1B18] font-receipt text-[11px]"
                />
                {statusMsg && (
                  <div className="font-receipt text-[11px] font-bold text-[#15803D]">
                    {statusMsg}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
