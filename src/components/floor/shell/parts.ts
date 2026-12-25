/** The shell's parts, each behind its boundary (`./held`): a throw takes that part, never the page. The layers and Find come from `./layers`, which loads them apart. */
import PlanSurface from '../plan/PlanView';
import { AddMenu as AddSurface } from '../thoughts/AddMenu';
import { Header as HeaderSurface } from './Header';
import { Footer as FooterSurface } from './Footer';
import { KeysDialog as KeysSurface } from './KeysDialog';
import { ProposeMenu as ProposeSurface } from './ProposeMenu';
import { ThisPoofDialog as ThisPoofSurface } from './devices/ThisPoofDialog';
import { closing, held, heldBar } from './held';
import { FindSurface, HallSurface, LoreSurface, RecordSurface, RoomSurface } from './layers';

export const PlanView = held('The plan', PlanSurface);
export const RoomPage = held('This room', RoomSurface);
export const LoreBoard = held('The lore', LoreSurface);
export const L2Page = held('This record', RecordSurface);
export const HallApp = held('The Hall', HallSurface);
export const Header = heldBar('The top bar', HeaderSurface);
export const Footer = heldBar('The bottom bar', FooterSurface);
export const FindDialog = closing(FindSurface);
export const AddMenu = closing(AddSurface);
export const KeysDialog = closing(KeysSurface);
export const ProposeMenu = closing(ProposeSurface);
export const ThisPoofDialog = closing(ThisPoofSurface);
