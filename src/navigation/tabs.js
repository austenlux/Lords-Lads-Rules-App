import RulesIcon from '../../assets/icons/rules.svg';
import CrownIcon from '../../assets/icons/crown.svg';
import ToolsIcon from '../../assets/icons/tools.svg';
import AboutIcon from '../../assets/icons/about.svg';

/** Tab order — index in this array is the pager page index. */
export const TABS = ['stump', 'lordsandlads', 'tools', 'more'];

export const TAB_CONFIG = {
  stump:        { Icon: RulesIcon, label: 'Stump' },
  lordsandlads: { Icon: CrownIcon, label: 'L&L' },
  tools:        { Icon: ToolsIcon, label: 'Tools' },
  more:         { Icon: AboutIcon, label: 'More' },
};

/** Tab bar height; also used for explicit page height on iOS to fix child layout. */
export const TAB_BAR_HEIGHT = 68;
/** Cap bottom inset so we don't reserve more than needed for the OS gesture bar. */
export const TAB_BAR_BOTTOM_INSET_MAX = 20;
/** iOS only: fixed height for the search header (fits icon and expanded bar; no jump on toggle). */
export const IOS_HEADER_BAR_HEIGHT = 72;

/** Tabs whose content is searchable; the search header is hidden on the others. */
export const SEARCHABLE_TABS = ['stump', 'lordsandlads'];

export function tabToIndex(tab) {
  return TABS.indexOf(tab);
}
