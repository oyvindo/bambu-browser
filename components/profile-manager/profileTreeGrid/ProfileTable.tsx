import * as React from 'react';

import { ChevronDown, ChevronRight } from 'lucide-react';

import { fileLabel } from '@/components/profile-manager/profileTreeGrid/profileTable/fileLabel';
import { ProfileColumnExportActions } from '@/components/profile-manager/profileTreeGrid/profileTable/ProfileColumnExportActions';
import { ProfilePathTooltip } from '@/components/profile-manager/profileTreeGrid/profileTable/ProfilePathTooltip';
import { STICKY_HEADER_SURFACE } from '@/components/profile-manager/profileTreeGrid/profileTreeGrid.constants';
import { PropertyHelpTooltipLazy } from '@/components/profile-manager/profileTreeGrid/PropertyHelpTooltipLazy';
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  BAMBU_FILAMENT_UI_TREE,
  BAMBU_PROCESS_UI_TREE,
  type BambuMappedGroup,
  buildCompleteUiTree,
  buildOrcaUiTree,
  type ColumnRoleLabels,
  formatBambuMappedValue,
  getInheritanceColumns,
  type InheritanceChainLevel,
  type SlicerSource,
  isLeafInheritanceOverride,
  mergedValueAt,
  profileKindForChain,
  propertyRowTitle,
} from '@/lib/bambu';
import { buildMergedProfileData } from '@/lib/bambu/chain-display';
import { buildPrusaUiTree, formatPrusaCell, prusaOverrideFlags } from '@/lib/prusa/mapping-prusa';
import { PRUSA_DEFAULTS_PATH } from '@/lib/prusa/prusa-values';
import { cn } from '@/lib/utils';
import { useLocale, useTranslations } from '@/localization';
import {
  localizedGroupLabel,
  localizedPropertyLabel,
  localizedSubgroupLabel,
} from '@/localization/profile-fields';

type UiTree = readonly BambuMappedGroup[];

/** Long values (g-code, notes) are truncated, so keep the full text in a tooltip. */
const VALUE_TITLE_MIN_LENGTH = 24;

type CollapsedState = {
  tree: UiTree;
  groups: Record<string, boolean>;
  subgroups: Record<string, boolean>;
};

/** Collapsing applies to the tree it happened in; another tree starts expanded. */
function collapsedForTree(state: CollapsedState, tree: UiTree): CollapsedState {
  return state.tree === tree ? state : { tree, groups: {}, subgroups: {} };
}

type ProfileTableProps = {
  activeExtruderIndex?: number;
  chain: readonly InheritanceChainLevel[];
  hasCompareAccordion: boolean;
  propertyFilter?: string;
  onPropertyFilterChange?: (value: string) => void;
  showOnlyChangedLeaf?: boolean;
  onEditLeaf?: () => void;
  slicer?: SlicerSource;
};

export const ProfileTable = ({
  activeExtruderIndex = 0,
  chain,
  hasCompareAccordion,
  propertyFilter = '',
  onPropertyFilterChange = () => {},
  showOnlyChangedLeaf = false,
  onEditLeaf,
  slicer = 'bambu',
}: ProfileTableProps) => {
  const t = useTranslations();
  const { locale } = useLocale();

  const propertySearchTrim = propertyFilter.trim().toLowerCase();
  const propertySearchActive = propertySearchTrim.length > 0;

  const isFilamentProfile = React.useMemo(
    () => profileKindForChain(chain, slicer) === 'filament',
    [chain, slicer],
  );

  const roleLabels = React.useMemo<ColumnRoleLabels>(
    () => ({
      profile: isFilamentProfile
        ? t('chainColumn.profileFilament')
        : slicer === 'prusa'
          ? t('chainColumn.profilePrint')
          : t('chainColumn.profileProcess'),
      root: t('chainColumn.root'),
      parent: t('chainColumn.parent'),
      level: (levelIndex: number) => t('chainColumn.level', { n: levelIndex }),
    }),
    [t, isFilamentProfile, slicer],
  );

  const columns = React.useMemo(
    () => getInheritanceColumns(chain, roleLabels),
    [chain, roleLabels],
  );
  const colCount = 1 + columns.length;

  // PrusaSlicer percentages are computed against the effective profile of each column.
  const mergedByColumn = React.useMemo(
    () =>
      slicer === 'prusa' ? columns.map((col) => buildMergedProfileData(chain, col.index)) : [],
    [chain, columns, slicer],
  );

  const profileKind = isFilamentProfile ? 'filament' : 'process';
  const uiTree = React.useMemo(
    () =>
      slicer === 'prusa'
        ? buildPrusaUiTree(profileKind, chain)
        : slicer === 'orca'
          ? buildOrcaUiTree(profileKind, chain)
          : buildCompleteUiTree(
              profileKind,
              chain,
              isFilamentProfile ? BAMBU_FILAMENT_UI_TREE : BAMBU_PROCESS_UI_TREE,
              slicer,
            ),
    [chain, isFilamentProfile, profileKind, slicer],
  );

  // Everything starts expanded, so only the collapsed ones are tracked. The
  // tree is part of the state so switching profile kind expands everything again.
  const [collapsed, setCollapsed] = React.useState<CollapsedState>(() => ({
    tree: uiTree,
    groups: {},
    subgroups: {},
  }));

  const collapsedInTree = collapsedForTree(collapsed, uiTree);

  const toggleGroup = React.useCallback(
    (id: string) => {
      setCollapsed((prev) => {
        const base = collapsedForTree(prev, uiTree);
        return { ...base, groups: { ...base.groups, [id]: !base.groups[id] } };
      });
    },
    [uiTree],
  );

  const toggleSubgroup = React.useCallback(
    (id: string) => {
      setCollapsed((prev) => {
        const base = collapsedForTree(prev, uiTree);
        return {
          ...base,
          subgroups: { ...base.subgroups, [id]: !base.subgroups[id] },
        };
      });
    },
    [uiTree],
  );

  // Rows that pass the filters, per group and subgroup.
  const visibleGroups = uiTree.map((group) => {
    const groupLabel = localizedGroupLabel(group.id, group.label, locale);
    const groupOpen = propertySearchActive ? true : !collapsedInTree.groups[group.id];
    const visibleSubgroups = group.subgroups
      .map((subgroup) => {
        const visibleProps = subgroup.properties.filter((p) => {
          const label = localizedPropertyLabel(p.key, p.label, locale, slicer);
          const searchable = [
            propertyRowTitle({ ...p, label }),
            p.key,
            groupLabel,
            localizedSubgroupLabel(subgroup.id, subgroup.label, locale),
          ]
            .join(' ')
            .toLowerCase();
          if (propertySearchTrim && !searchable.includes(propertySearchTrim)) {
            return false;
          }
          if (!showOnlyChangedLeaf) return true;
          return isLeafInheritanceOverride(chain, p.key, p.unit, activeExtruderIndex);
        });
        const subOpen = propertySearchActive ? true : !collapsedInTree.subgroups[subgroup.id];
        return { subgroup, visibleProps, subOpen };
      })
      .filter((x) => x.visibleProps.length > 0);
    return { group, groupLabel, groupOpen, visibleSubgroups };
  });

  // Zebra striping runs over the rows that are drawn, across groups.
  const oddStripeRows = new Set<object>();
  let drawnRows = 0;
  for (const { groupOpen, visibleSubgroups } of visibleGroups) {
    if (!groupOpen) continue;
    for (const { subOpen, visibleProps } of visibleSubgroups) {
      if (!subOpen) continue;
      for (const prop of visibleProps) {
        if (drawnRows % 2 === 1) oddStripeRows.add(prop);
        drawnRows += 1;
      }
    }
  }

  return (
    <table className='w-full min-w-max caption-bottom border-separate border-spacing-0 text-sm'>
      <TableHeader
        className={cn('sticky top-0 z-30 isolate [&_tr]:border-0', STICKY_HEADER_SURFACE)}
      >
        <TableRow className='border-0 bg-background hover:bg-transparent'>
          <TableHead
            className={cn(
              'border-border min-w-0 border-b bg-background p-4 align-bottom',
              hasCompareAccordion ? '' : 'rounded-tl-lg',
            )}
          >
            <div className='flex w-full min-w-0 items-end justify-between gap-4'>
              <span className='text-foreground shrink-0 text-lg font-bold tracking-tight'>
                {t('treeGrid.columnProperty')}
              </span>
              <div className='flex min-w-0 shrink flex-col items-start gap-1.5'>
                <span className='text-muted-foreground block text-xs font-medium'>
                  {t('treeGrid.filterLabel')}
                </span>
                <input
                  type='search'
                  value={propertyFilter}
                  onChange={(e) => onPropertyFilterChange(e.target.value)}
                  placeholder={t('treeGrid.propertySearchPlaceholder')}
                  className='border-input bg-background placeholder:text-muted-foreground h-8 w-full min-w-40 max-w-56 rounded-md border px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50'
                  aria-label={t('treeGrid.propertySearchPlaceholder')}
                />
              </div>
            </div>
          </TableHead>
          {columns.map((col, colIdx) => {
            const name = Object.values(PRUSA_DEFAULTS_PATH).includes(col.level.relativePath)
              ? t('chainColumn.prusaDefaults')
              : fileLabel(col.level.relativePath);
            const isLastHead = colIdx === columns.length - 1;
            return (
              <TableHead
                key={col.index}
                className={cn(
                  'border-border min-w-30 max-w-50 border-b bg-background py-5 align-bottom',
                  isLastHead && 'rounded-tr-lg',
                )}
              >
                <div className='mb-1 flex items-center gap-1.5'>
                  <ProfileColumnExportActions
                    chain={chain}
                    columnIndex={col.index}
                    slicer={slicer}
                    onEdit={
                      colIdx === columns.length - 1 &&
                      onEditLeaf &&
                      (col.level.relativePath.startsWith('user/') ||
                        col.level.relativePath.startsWith('users/') ||
                        (slicer === 'prusa' &&
                          /^(print|filament)\//.test(col.level.relativePath))) &&
                      String(col.level.data.from).toLowerCase() !== 'system'
                        ? onEditLeaf
                        : undefined
                    }
                  />
                  <span className='text-muted-foreground text-xl font-semibold tracking-wide uppercase'>
                    {col.roleLabel}
                  </span>
                </div>
                <ProfilePathTooltip filename={name} relativePath={col.level.relativePath} />
              </TableHead>
            );
          })}
        </TableRow>
      </TableHeader>
      <TableBody className='[&_tr]:border-0'>
        {visibleGroups.map(({ group, groupLabel, groupOpen, visibleSubgroups }, groupIndex) => {
          const isLastGroup = groupIndex === uiTree.length - 1;
          if (visibleSubgroups.length === 0) return null;
          return (
            <React.Fragment key={group.id}>
              <TableRow className='border-0 bg-transparent hover:bg-transparent dark:hover:bg-transparent'>
                <TableCell colSpan={colCount} className='p-0'>
                  <div className='bg-muted/80 hover:bg-muted mx-2 rounded-md'>
                    <button
                      type='button'
                      onClick={() => toggleGroup(group.id)}
                      className='text-foreground flex w-full items-center gap-2 px-2 py-3 text-left text-sm font-semibold tracking-tight uppercase'
                    >
                      {groupOpen ? (
                        <ChevronDown className='size-4 shrink-0 opacity-70' aria-hidden />
                      ) : (
                        <ChevronRight className='size-4 shrink-0 opacity-70' aria-hidden />
                      )}
                      {groupLabel}
                    </button>
                  </div>
                </TableCell>
              </TableRow>
              {groupOpen &&
                visibleSubgroups.map(({ subgroup, visibleProps, subOpen }) => {
                  const subgroupLabel = localizedSubgroupLabel(subgroup.id, subgroup.label, locale);
                  return (
                    <React.Fragment key={subgroup.id}>
                      <TableRow className='border-0 bg-transparent hover:bg-transparent dark:hover:bg-transparent'>
                        <TableCell colSpan={colCount} className='p-0'>
                          <div className='bg-muted/35 hover:bg-muted/60 mx-2 rounded-md'>
                            <button
                              type='button'
                              onClick={() => toggleSubgroup(subgroup.id)}
                              className='text-muted-foreground flex w-full items-center gap-2 py-2.5 pl-10 pr-2 text-left text-xs font-medium'
                            >
                              {subOpen ? (
                                <ChevronDown className='size-3.5 shrink-0 opacity-70' aria-hidden />
                              ) : (
                                <ChevronRight
                                  className='size-3.5 shrink-0 opacity-70'
                                  aria-hidden
                                />
                              )}
                              {subgroupLabel}
                            </button>
                          </div>
                        </TableCell>
                      </TableRow>
                      {subOpen &&
                        visibleProps.map((prop) => {
                          const key = prop.key;
                          const unit = prop.unit;
                          const propertyLabel = localizedPropertyLabel(
                            key,
                            prop.label,
                            locale,
                            slicer,
                          );
                          const title = propertyRowTitle({
                            ...prop,
                            label: propertyLabel,
                          });

                          const effectiveValues = columns.map((col) =>
                            mergedValueAt(chain, col.index, key),
                          );

                          const cellTexts = effectiveValues.map((v, i) =>
                            slicer === 'prusa'
                              ? formatPrusaCell(
                                  key,
                                  v,
                                  mergedByColumn[i] ?? {},
                                  unit,
                                  activeExtruderIndex,
                                  locale,
                                )
                              : formatBambuMappedValue(v, unit, activeExtruderIndex, locale),
                          );

                          const overridesParent =
                            slicer === 'prusa'
                              ? prusaOverrideFlags(
                                  key,
                                  effectiveValues,
                                  unit,
                                  activeExtruderIndex,
                                  locale,
                                )
                              : cellTexts.map((text, i) => i > 0 && text !== cellTexts[i - 1]);

                          const rowStripe = oddStripeRows.has(prop)
                            ? 'bg-muted/20'
                            : 'bg-background';

                          return (
                            <TableRow
                              key={key}
                              className={cn(
                                'border-border border-0 transition-colors',
                                rowStripe,
                                'hover:bg-accent/40',
                              )}
                            >
                              <TableCell
                                className={cn(
                                  'border-border w-px max-w-fit border-b py-3 pl-28 align-middle whitespace-nowrap',
                                  rowStripe,
                                )}
                              >
                                <div className='flex max-w-max flex-nowrap items-baseline gap-x-1.5'>
                                  <span className='text-foreground/80 text-sm font-normal whitespace-nowrap'>
                                    {title}
                                  </span>
                                  <PropertyHelpTooltipLazy
                                    label={title}
                                    propertyKey={key}
                                    profileKind={profileKind}
                                    slicer={slicer}
                                  />
                                </div>
                                <span
                                  className='text-muted-foreground mt-0.5 block max-w-max font-mono text-[10px] whitespace-nowrap'
                                  title={key}
                                >
                                  {key}
                                </span>
                              </TableCell>
                              {columns.map((col, i) => (
                                <TableCell
                                  key={col.index}
                                  className={cn(
                                    'border-border border-b py-3 align-middle',
                                    rowStripe,
                                  )}
                                  title={col.level.relativePath}
                                >
                                  <span
                                    className={cn(
                                      'text-foreground inline-flex min-h-6.5 max-w-full items-center font-mono text-sm tabular-nums',
                                      overridesParent[i] &&
                                        'bg-profile-changed text-profile-changed-foreground rounded-[calc(var(--radius-md)/2)] px-3 py-1 shadow-sm',
                                    )}
                                  >
                                    <span
                                      className='block max-w-50 truncate'
                                      title={
                                        cellTexts[i].length > VALUE_TITLE_MIN_LENGTH
                                          ? cellTexts[i]
                                          : undefined
                                      }
                                    >
                                      {cellTexts[i]}
                                    </span>
                                  </span>
                                </TableCell>
                              ))}
                            </TableRow>
                          );
                        })}
                    </React.Fragment>
                  );
                })}
              {!isLastGroup ? (
                <TableRow className='h-5 border-0 bg-transparent hover:bg-transparent'>
                  <TableCell colSpan={colCount} className='h-5 border-0 p-0' aria-hidden />
                </TableRow>
              ) : null}
            </React.Fragment>
          );
        })}
      </TableBody>
    </table>
  );
};
