import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  Ban,
  Cable,
  Check,
  ChevronDown,
  ChevronLeft,
  CircuitBoard,
  Clipboard,
  Clock,
  Copy,
  Cpu,
  Database,
  Download,
  ExternalLink,
  Eye,
  Fan,
  FileText,
  Gamepad2,
  Gpu,
  GripVertical,
  HardDrive,
  Heading,
  Headphones,
  KeyRound,
  Keyboard,
  Laptop,
  List,
  LogOut,
  MemoryStick,
  MessageCircle,
  Monitor,
  Mouse,
  Package,
  PcCase,
  Pencil,
  Phone,
  PhoneOff,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Send,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Trash2,
  Truck,
  Undo2,
  Unlink,
  Upload,
  User,
  Wallet,
  Wifi,
  X,
  Zap,
  type LucideIcon
} from "lucide-react";
import { ICON_STROKE } from "./variants";

export interface IconProps {
  size?: number;
  className?: string;
}

function wrap(Icon: LucideIcon, extraClass?: string) {
  const Wrapped = ({ size = 20, className }: IconProps) => (
    <Icon
      size={size}
      strokeWidth={ICON_STROKE}
      aria-hidden="true"
      className={extraClass ? (className ? `shrink-0 ${extraClass} ${className}` : `shrink-0 ${extraClass}`) : (className ? `shrink-0 ${className}` : "shrink-0")}
    />
  );
  Wrapped.displayName = Icon.displayName ?? Icon.name;
  return Wrapped;
}

export const AlertIcon = wrap(AlertTriangle);
export const ArrowBackIcon = wrap(ArrowLeft, "rtl:-scale-x-100");
export const ArrowDownIcon = wrap(ArrowDown);
export const ArrowEndIcon = wrap(ArrowRight, "rtl:-scale-x-100");
export const ArrowUpIcon = wrap(ArrowUp);
export const BanIcon = wrap(Ban);
export const BoardIcon = wrap(CircuitBoard);
export const BoxIcon = wrap(Package);
export const BulletListIcon = wrap(List);
export const CableIcon = wrap(Cable);
export const CartIcon = wrap(ShoppingCart);
export const CaseIcon = wrap(PcCase);
export const CheckIcon = wrap(Check);
export const ChevronDownIcon = wrap(ChevronDown);
export const ChevronStartIcon = wrap(ChevronLeft, "rtl:-scale-x-100");
export const ClipboardIcon = wrap(Clipboard);
export const ClockIcon = wrap(Clock);
export const CloseIcon = wrap(X);
export const CopyIcon = wrap(Copy);
export const CpuIcon = wrap(Cpu);
export const DatabaseIcon = wrap(Database);
export const DocumentIcon = wrap(FileText);
export const DownloadIcon = wrap(Download);
export const ExternalIcon = wrap(ExternalLink);
export const EyeIcon = wrap(Eye);
export const FanIcon = wrap(Fan);
export const GamepadIcon = wrap(Gamepad2);
export const GearIcon = wrap(Settings);
export const GpuIcon = wrap(Gpu);
export const GripIcon = wrap(GripVertical);
export const HeadingIcon = wrap(Heading);
export const HeadsetIcon = wrap(Headphones);
export const KeyIcon = wrap(KeyRound);
export const KeyboardIcon = wrap(Keyboard);
export const LaptopIcon = wrap(Laptop);
export const LogoutIcon = wrap(LogOut);
export const MonitorIcon = wrap(Monitor);
export const MouseIcon = wrap(Mouse);
export const PencilIcon = wrap(Pencil);
export const PhoneIcon = wrap(Phone);
export const PhoneOffIcon = wrap(PhoneOff);
export const PlusIcon = wrap(Plus);
export const PowerIcon = wrap(Zap);
export const PrinterIcon = wrap(Printer);
export const RamIcon = wrap(MemoryStick);
export const RefreshIcon = wrap(RefreshCw);
export const SaveIcon = wrap(Save);
export const SendIcon = wrap(Send);
export const ShieldIcon = wrap(ShieldCheck);
export const StorageIcon = wrap(HardDrive);
export const SwapIcon = wrap(ArrowLeftRight);
export const TrashIcon = wrap(Trash2);
export const TruckIcon = wrap(Truck);
export const UndoIcon = wrap(Undo2);
export const UnlinkIcon = wrap(Unlink);
export const UploadIcon = wrap(Upload);
export const UserIcon = wrap(User);
export const WalletIcon = wrap(Wallet);
export const WhatsAppIcon = wrap(MessageCircle);
export const WifiIcon = wrap(Wifi);
