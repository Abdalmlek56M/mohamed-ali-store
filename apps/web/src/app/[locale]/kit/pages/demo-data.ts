import type { PaymentMethodKey } from "@/components/ui/payment-marks-rules";
import type { MenuCategory, StorefrontData } from "@/lib/storefront";

export interface LocalizedText {
  ar: string;
  en: string;
}

export interface DemoSpecRow {
  key: string;
  label: LocalizedText;
  value: LocalizedText | string;
  ltr?: boolean;
}

export interface DemoFaqRow {
  id: string;
  question: LocalizedText;
  answer: LocalizedText;
}

export interface DemoItem {
  slug: string;
  name: string;
  brand: string;
  brandSlug: string;
  categorySlug: string;
  subCategorySlug: string;
  condition: "New" | "Used";
  price: number;
  previousPrice?: number;
  deal?: boolean;
  soldOut?: boolean;
  stockCount: number;
  arrivedBucket: "today" | "week";
  vramGb?: number;
  contextPrices: {
    inBuild: number;
    withBoard?: number;
    alone: number;
  };
  photos: readonly string[];
  summary: LocalizedText;
  specs: readonly DemoSpecRow[];
  faqs: readonly DemoFaqRow[];
}

export interface DemoBundleAddon {
  id: string;
  name: LocalizedText;
  price: number;
  defaultSelected?: boolean;
}

export interface DemoBundleTicket {
  id: string;
  title: LocalizedText;
  tag: LocalizedText;
  endsAtLabel?: LocalizedText;
  photo: string;
  secondaryPhotos?: readonly string[];
  basePrice: number;
  previousPrice?: number;
  featured?: boolean;
  parts: readonly {
    name: string;
    condition: "New" | "Used";
    productSlug?: string;
  }[];
  addons: readonly DemoBundleAddon[];
}

export interface DemoReadyBuild {
  code: string;
  title: LocalizedText;
  usage: LocalizedText;
  badge?: "cheapest" | "strongest";
  photo: string;
  cpu: string;
  gpu: string;
  board: string;
  ram: string;
  storage: string;
  psu: string;
  price: number;
  previousPrice?: number;
}

export interface DemoBrand {
  slug: string;
  name: string;
  count: number;
  /** Real logo comes from Admin API in production (`Brand.logoStorageKey`); null in demo per spec. */
  logoUrl: string | null;
}

export interface DemoBudgetBand {
  id: string;
  label: LocalizedText;
  min: number | null;
  max: number | null;
  availableTotal: number;
}

export interface DemoCategoryNode extends Omit<MenuCategory, "children"> {
  availableCount?: number | null;
  children: DemoCategoryNode[];
}

export const DEMO_PAYMENT_METHODS: readonly PaymentMethodKey[] = ["cash", "instaPay", "wallet"];

export const DEMO_CATEGORIES: DemoCategoryNode[] = [
  {
    id: "cat-gpus",
    slug: "gpus",
    name: "كروت الشاشة",
    nameEn: "Graphics Cards",
    icon: "gpu",
    image: null,
    availableCount: 38,
    children: [
      { id: "sub-nvidia", slug: "nvidia", name: "NVIDIA GeForce", nameEn: "NVIDIA GeForce", icon: null, image: null, availableCount: 22, children: [] },
      { id: "sub-radeon", slug: "radeon", name: "AMD Radeon", nameEn: "AMD Radeon", icon: null, image: null, availableCount: 16, children: [] }
    ]
  },
  {
    id: "cat-cpus",
    slug: "cpus",
    name: "المعالجات",
    nameEn: "Processors",
    icon: "cpu",
    image: null,
    availableCount: 29,
    children: [
      { id: "sub-am5", slug: "ryzen-am5", name: "AMD Ryzen AM5", nameEn: "AMD Ryzen AM5", icon: null, image: null, availableCount: 12, children: [] },
      { id: "sub-am4", slug: "ryzen-am4", name: "AMD Ryzen AM4", nameEn: "AMD Ryzen AM4", icon: null, image: null, availableCount: 17, children: [] }
    ]
  },
  {
    id: "cat-boards",
    slug: "boards",
    name: "اللوحات الأم",
    nameEn: "Motherboards",
    icon: "board",
    image: null,
    availableCount: 24,
    children: [
      { id: "sub-asus-mb", slug: "asus-boards", name: "ASUS TUF & Prime", nameEn: "ASUS TUF & Prime", icon: null, image: null, availableCount: 13, children: [] },
      { id: "sub-asrock-mb", slug: "asrock-boards", name: "ASRock & GIGABYTE", nameEn: "ASRock & GIGABYTE", icon: null, image: null, availableCount: 11, children: [] }
    ]
  },
  {
    id: "cat-ram",
    slug: "memory",
    name: "الذاكرة العشوائية",
    nameEn: "Memory (RAM)",
    icon: "ram",
    image: null,
    availableCount: 41,
    children: [
      { id: "sub-ddr4", slug: "ddr4", name: "DDR4 2666–3600", nameEn: "DDR4 2666–3600", icon: null, image: null, availableCount: 27, children: [] },
      { id: "sub-ddr5", slug: "ddr5", name: "DDR5 5600–6400", nameEn: "DDR5 5600–6400", icon: null, image: null, availableCount: 14, children: [] }
    ]
  },
  {
    id: "cat-storage",
    slug: "storage",
    name: "وحدات التخزين",
    nameEn: "NVMe & SSD Storage",
    icon: "storage",
    image: null,
    availableCount: 36,
    children: [
      { id: "sub-gen4", slug: "nvme-gen4", name: "NVMe PCIe 4.0", nameEn: "NVMe PCIe 4.0", icon: null, image: null, availableCount: 19, children: [] },
      { id: "sub-gen3", slug: "nvme-gen3", name: "NVMe PCIe 3.0", nameEn: "NVMe PCIe 3.0", icon: null, image: null, availableCount: 17, children: [] }
    ]
  },
  {
    id: "cat-psu",
    slug: "power",
    name: "مزودات الطاقة",
    nameEn: "Power Supplies",
    icon: "power",
    image: null,
    availableCount: 18,
    children: [
      { id: "sub-modular", slug: "psu-modular", name: "Full Modular Gold", nameEn: "Full Modular Gold", icon: null, image: null, availableCount: 7, children: [] },
      { id: "sub-bronze", slug: "psu-bronze", name: "600W–750W Bronze", nameEn: "600W–750W Bronze", icon: null, image: null, availableCount: 11, children: [] }
    ]
  },
  {
    id: "cat-cooling",
    slug: "cooling",
    name: "التبريد الهوائي",
    nameEn: "CPU Coolers",
    icon: "fan",
    image: null,
    availableCount: 15,
    children: [
      { id: "sub-dual-tower", slug: "dual-tower", name: "مبردات مزدوجة الأبراج", nameEn: "Dual-Tower Coolers", icon: null, image: null, availableCount: 5, children: [] },
      { id: "sub-single-tower", slug: "single-tower", name: "مبردات 120mm", nameEn: "120mm Tower Coolers", icon: null, image: null, availableCount: 10, children: [] }
    ]
  }
];

export const DEMO_BRANDS: readonly DemoBrand[] = [
  { slug: "msi", name: "MSI", count: 29, logoUrl: null },
  { slug: "gigabyte", name: "GIGABYTE", count: 24, logoUrl: null },
  { slug: "asus", name: "ASUS", count: 31, logoUrl: null },
  { slug: "amd", name: "AMD", count: 34, logoUrl: null },
  { slug: "sapphire", name: "SAPPHIRE", count: 14, logoUrl: null },
  { slug: "xfx", name: "XFX", count: 11, logoUrl: null },
  { slug: "asrock", name: "ASRock", count: 16, logoUrl: null },
  { slug: "corsair", name: "CORSAIR", count: 22, logoUrl: null },
  { slug: "samsung", name: "SAMSUNG", count: 18, logoUrl: null },
  { slug: "kingston", name: "KINGSTON", count: 25, logoUrl: null },
  { slug: "noctua", name: "NOCTUA", count: 6, logoUrl: null },
  { slug: "cooler-master", name: "COOLER MASTER", count: 15, logoUrl: null },
  { slug: "seasonic", name: "SEASONIC", count: 9, logoUrl: null }
];

const SHARED_FAQS: readonly DemoFaqRow[] = [
  {
    id: "f-shipping",
    question: {
      ar: "كيف يتم الشحن خارج الإسكندرية أو الاستلام من المحل؟",
      en: "How does shipping outside Alexandria or shop pickup work?"
    },
    answer: {
      ar: "الشحن لكل المحافظات بتغليف محكم ضد الصدمات، أو الاستلام المباشر من فرع المحل في سوق الكمبيوتر بسموحة وتجربة القطعة على البنش قبل الاستلام.",
      en: "Shock-protected courier shipping covers all governorates, or you can pick up directly at our Smouha Computer Market shop and see the part running on our test bench."
    }
  },
  {
    id: "f-context",
    question: {
      ar: "لماذا يختلف السعر بين التجميعة الكاملة والبيع المنفرد؟",
      en: "Why does the price change between a full build and buying the part alone?"
    },
    answer: {
      ar: "تحصل على سعر التجميعة المخفض عند شراء القطعة ضمن جهاز كامل من المحل (يضم معالجًا ولوحة أم)، أو سعر الباندل مع لوحة أم، بينما يسري السعر المنفرد عند شراء القطعة وحدها.",
      en: "You get the discounted build rate when ordering the part inside a complete PC (including CPU and motherboard) or paired with a motherboard, and the standalone rate when buying the single part."
    }
  },
  {
    id: "f-trade",
    question: {
      ar: "هل يمكن استبدال قطعتي القديمة بهذه القطعة ودفع الفرق؟",
      en: "Can I trade in my current part toward this item and pay the difference?"
    },
    answer: {
      ar: "نعم — أرسل موديل قطعتك الحالية وصورها عبر واتساب أو من صفحة خدمات المحل، ونحدد لك قيمة الخصم المباشر من سعر القطعة الجديدة.",
      en: "Yes — message us your current part model and photos on WhatsApp or via Shop Services, and its trade-in value comes straight off the price."
    }
  }
];

const BASE_ITEMS: readonly DemoItem[] = [
  {
    slug: "msi-rtx-4060-ventus-2x",
    name: "MSI GeForce RTX 4060 VENTUS 2X BLACK 8GB OC GDDR6",
    brand: "MSI",
    brandSlug: "msi",
    categorySlug: "gpus",
    subCategorySlug: "nvidia",
    condition: "New",
    price: 16200,
    previousPrice: 17100,
    deal: true,
    stockCount: 4,
    arrivedBucket: "today",
    vramGb: 8,
    contextPrices: { inBuild: 15650, withBoard: 15950, alone: 16200 },
    photos: [
      "/kit-demo/gpu-rtx3070-msi.jpg",
      "/kit-demo/pc-interior.jpg",
      "/kit-demo/gpu-rtx3090-gigabyte.jpg",
      "/kit-demo/pc-gaming.jpg"
    ],
    summary: {
      ar: "نسخة المصنع المكسورة السرعة بتبريد TORX Fan 4.0 المزدوج واستهلاك طاقة 115W فقط بمنفذ 8-Pin واحد — مناسبة للألعاب الحديثة وصناعة المحتوى.",
      en: "Factory-overclocked card with dual TORX Fan 4.0 cooling and a 115W board draw over a single 8-pin power connector — built for gaming and creator workloads."
    },
    specs: [
      { key: "arch", label: { ar: "المعمارية الرسومية", en: "GPU Architecture" }, value: "NVIDIA Ada Lovelace (AD107)", ltr: true },
      { key: "vram", label: { ar: "حجم ونوع الذاكرة", en: "Memory Size & Type" }, value: "8 GB GDDR6 · 128-bit", ltr: true },
      { key: "boost", label: { ar: "تردد التعزيز (OC)", en: "Boost Clock (OC)" }, value: "2505 MHz", ltr: true },
      { key: "bus", label: { ar: "واجهة التوصيل", en: "Bus Interface" }, value: "PCI Express 4.0 x8", ltr: true },
      { key: "ports", label: { ar: "منافذ العرض", en: "Display Outputs" }, value: "3× DisplayPort 1.4a · 1× HDMI 2.1a", ltr: true },
      { key: "tdp", label: { ar: "استهلاك الطاقة", en: "Board Power (TDP)" }, value: "115 W (1× 8-Pin)", ltr: true },
      { key: "psu", label: { ar: "الباور الموصى به", en: "Recommended PSU" }, value: "550 W", ltr: true },
      { key: "dims", label: { ar: "طول الكارت", en: "Card Length" }, value: "199 × 120 × 41 mm", ltr: true }
    ],
    faqs: SHARED_FAQS
  },
  {
    slug: "msi-rtx-3070-ventus-3x",
    name: "MSI GeForce RTX 3070 VENTUS 3X OC 8GB GDDR6",
    brand: "MSI",
    brandSlug: "msi",
    categorySlug: "gpus",
    subCategorySlug: "nvidia",
    condition: "Used",
    price: 14600,
    previousPrice: 15400,
    deal: true,
    stockCount: 1,
    arrivedBucket: "today",
    vramGb: 8,
    contextPrices: { inBuild: 14100, withBoard: 14350, alone: 14600 },
    photos: [
      "/kit-demo/gpu-rtx3070-msi.jpg",
      "/kit-demo/pc-interior.jpg",
      "/kit-demo/pc-gaming.jpg"
    ],
    summary: {
      ar: "تبريد ثلاثي المراوح مع لوح خلفي معدني كامل لتشتيت الحرارة واستقرار التردد تحت الضغط الطويل.",
      en: "Triple-fan cooler with full-length backplate keeping clocks steady under sustained gaming and render loads."
    },
    specs: [
      { key: "vram", label: { ar: "الذاكرة", en: "Memory" }, value: "8 GB GDDR6 · 256-bit", ltr: true },
      { key: "boost", label: { ar: "تردد التعزيز", en: "Boost Clock" }, value: "1755 MHz", ltr: true },
      { key: "tdp", label: { ar: "استهلاك الطاقة", en: "Board Power" }, value: "220 W (2× 8-Pin)", ltr: true },
      { key: "psu", label: { ar: "الباور الموصى به", en: "Recommended PSU" }, value: "650 W", ltr: true }
    ],
    faqs: SHARED_FAQS
  },
  {
    slug: "gigabyte-rtx-3090-eagle",
    name: "GIGABYTE GeForce RTX 3090 EAGLE OC 24GB GDDR6X",
    brand: "GIGABYTE",
    brandSlug: "gigabyte",
    categorySlug: "gpus",
    subCategorySlug: "nvidia",
    condition: "Used",
    price: 31500,
    previousPrice: 33000,
    deal: true,
    stockCount: 1,
    arrivedBucket: "today",
    vramGb: 24,
    contextPrices: { inBuild: 30600, withBoard: 31100, alone: 31500 },
    photos: [
      "/kit-demo/gpu-rtx3090-gigabyte.jpg",
      "/kit-demo/pc-interior.jpg"
    ],
    summary: {
      ar: "ذاكرة 24GB GDDR6X لمشاريع الذكاء الاصطناعي والريندر الثلاثي الأبعاد الثقيل بتبريد WINDFORCE 3X.",
      en: "24GB GDDR6X VRAM tailored for local AI models, 3D rendering, and heavy workstation timelines with WINDFORCE 3X cooling."
    },
    specs: [
      { key: "vram", label: { ar: "الذاكرة", en: "Memory" }, value: "24 GB GDDR6X · 384-bit", ltr: true },
      { key: "tdp", label: { ar: "استهلاك الطاقة", en: "Board Power" }, value: "350 W (2× 8-Pin)", ltr: true },
      { key: "psu", label: { ar: "الباور الموصى به", en: "Recommended PSU" }, value: "750 W", ltr: true }
    ],
    faqs: SHARED_FAQS
  },
  {
    slug: "amd-rx-7900-xt-20gb",
    name: "AMD Radeon RX 7900 XT 20GB GDDR6 Reference Edition",
    brand: "AMD",
    brandSlug: "amd",
    categorySlug: "gpus",
    subCategorySlug: "radeon",
    condition: "New",
    price: 36900,
    stockCount: 2,
    arrivedBucket: "week",
    vramGb: 20,
    contextPrices: { inBuild: 35800, withBoard: 36350, alone: 36900 },
    photos: [
      "/kit-demo/gpu-rx7900xt.jpg",
      "/kit-demo/pc-gaming.jpg"
    ],
    summary: {
      ar: "معمارية RDNA 3 بذاكرة 20GB GDDR6 ومخرج USB-C مع DisplayPort 2.1.",
      en: "RDNA 3 flagship-tier graphics with 20GB GDDR6 memory and DisplayPort 2.1 + USB-C output."
    },
    specs: [
      { key: "vram", label: { ar: "الذاكرة", en: "Memory" }, value: "20 GB GDDR6 · 320-bit", ltr: true },
      { key: "tdp", label: { ar: "استهلاك الطاقة", en: "Board Power" }, value: "315 W (2× 8-Pin)", ltr: true },
      { key: "psu", label: { ar: "الباور الموصى به", en: "Recommended PSU" }, value: "750 W", ltr: true }
    ],
    faqs: SHARED_FAQS
  },
  {
    slug: "sapphire-rx-560-4gb",
    name: "SAPPHIRE PULSE Radeon RX 560 4GB GDDR5",
    brand: "SAPPHIRE",
    brandSlug: "sapphire",
    categorySlug: "gpus",
    subCategorySlug: "radeon",
    condition: "Used",
    price: 2950,
    stockCount: 1,
    arrivedBucket: "week",
    vramGb: 4,
    contextPrices: { inBuild: 2750, alone: 2950 },
    photos: ["/kit-demo/gpu-rx560-sapphire.png"],
    summary: {
      ar: "كارت اقتصادي منخفض الاستهلاك للأجهزة المكتبية والألعاب التنافسية الخفيفة.",
      en: "Low-power budget graphics card suited for office upgrades and light esports titles."
    },
    specs: [
      { key: "vram", label: { ar: "الذاكرة", en: "Memory" }, value: "4 GB GDDR5 · 128-bit", ltr: true },
      { key: "tdp", label: { ar: "استهلاك الطاقة", en: "Board Power" }, value: "75 W", ltr: true }
    ],
    faqs: SHARED_FAQS
  },
  {
    slug: "xfx-rx-6750-xt-qick",
    name: "XFX Speedster QICK 319 Radeon RX 6750 XT Core 12GB GDDR6",
    brand: "XFX",
    brandSlug: "xfx",
    categorySlug: "gpus",
    subCategorySlug: "radeon",
    condition: "Used",
    price: 13900,
    soldOut: true,
    stockCount: 0,
    arrivedBucket: "today",
    vramGb: 12,
    contextPrices: { inBuild: 13400, withBoard: 13650, alone: 13900 },
    photos: [
      "/kit-demo/gpu-rx6750xt-xfx.jpg",
      "/kit-demo/gpu-rx7900xt.jpg",
      "/kit-demo/pc-interior.jpg"
    ],
    summary: {
      ar: "نسخة QICK 319 ثلاثية المراوح بذاكرة 12GB GDDR6 — جميع الوحدات الحالية مباعة؛ اترك رقمك للتنبيه الفوري عند استلام وحدة جديدة.",
      en: "Triple-fan QICK 319 12GB GDDR6 card — current stock is sold out; leave your mobile number below for an instant restock alert."
    },
    specs: [
      { key: "arch", label: { ar: "المعمارية الرسومية", en: "GPU Architecture" }, value: "AMD RDNA 2 (Navi 22)", ltr: true },
      { key: "vram", label: { ar: "حجم ونوع الذاكرة", en: "Memory Size & Type" }, value: "12 GB GDDR6 · 192-bit", ltr: true },
      { key: "boost", label: { ar: "تردد التعزيز", en: "Boost Clock" }, value: "2600 MHz", ltr: true },
      { key: "ports", label: { ar: "منافذ العرض", en: "Display Outputs" }, value: "3× DisplayPort 1.4 · 1× HDMI 2.1", ltr: true },
      { key: "tdp", label: { ar: "استهلاك الطاقة", en: "Board Power (TDP)" }, value: "250 W (2× 8-Pin)", ltr: true },
      { key: "dims", label: { ar: "طول الكارت", en: "Card Length" }, value: "323 × 132 × 51 mm", ltr: true }
    ],
    faqs: SHARED_FAQS
  },
  {
    slug: "amd-ryzen-9-9950x",
    name: "AMD Ryzen 9 9950X 16-Core 32-Thread 5.7GHz Socket AM5",
    brand: "AMD",
    brandSlug: "amd",
    categorySlug: "cpus",
    subCategorySlug: "ryzen-am5",
    condition: "New",
    price: 29800,
    previousPrice: 31200,
    deal: true,
    stockCount: 3,
    arrivedBucket: "today",
    contextPrices: { inBuild: 28900, withBoard: 29300, alone: 29800 },
    photos: ["/kit-demo/cpu-ryzen9-9950x.jpg", "/kit-demo/cpu-ryzen9-7900x.jpg"],
    summary: {
      ar: "معالج الفئة العليا بمعمارية Zen 5 بـ 16 نواة و 32 مسارًا لأقوى محطات العمل والمونتاج.",
      en: "16-core, 32-thread Zen 5 flagship desktop processor built for heavy compilation, 3D rendering, and gaming."
    },
    specs: [
      { key: "cores", label: { ar: "الأنوية والمسارات", en: "Cores / Threads" }, value: "16C / 32T", ltr: true },
      { key: "socket", label: { ar: "المقبس", en: "Socket" }, value: "AM5", ltr: true },
      { key: "boost", label: { ar: "أقصى تردد", en: "Max Boost Clock" }, value: "5.7 GHz", ltr: true }
    ],
    faqs: SHARED_FAQS
  },
  {
    slug: "amd-ryzen-9-7900x",
    name: "AMD Ryzen 9 7900X 12-Core 24-Thread 5.6GHz Socket AM5",
    brand: "AMD",
    brandSlug: "amd",
    categorySlug: "cpus",
    subCategorySlug: "ryzen-am5",
    condition: "Used",
    price: 16900,
    stockCount: 1,
    arrivedBucket: "week",
    contextPrices: { inBuild: 16300, withBoard: 16600, alone: 16900 },
    photos: ["/kit-demo/cpu-ryzen9-7900x.jpg"],
    summary: {
      ar: "12 نواة بتردد يصل إلى 5.6GHz على مقبس AM5 مع رسوميات مدمجة.",
      en: "12-core Zen 4 processor boosting to 5.6GHz on Socket AM5."
    },
    specs: [
      { key: "cores", label: { ar: "الأنوية والمسارات", en: "Cores / Threads" }, value: "12C / 24T", ltr: true },
      { key: "socket", label: { ar: "المقبس", en: "Socket" }, value: "AM5", ltr: true }
    ],
    faqs: SHARED_FAQS
  },
  {
    slug: "amd-ryzen-7-1800x",
    name: "AMD Ryzen 7 1800X 8-Core 16-Thread 3.6GHz Socket AM4",
    brand: "AMD",
    brandSlug: "amd",
    categorySlug: "cpus",
    subCategorySlug: "ryzen-am4",
    condition: "Used",
    price: 2650,
    stockCount: 2,
    arrivedBucket: "week",
    contextPrices: { inBuild: 2450, withBoard: 2550, alone: 2650 },
    photos: ["/kit-demo/cpu-ryzen7-1800x.jpg"],
    summary: {
      ar: "ترقية اقتصادية بـ 8 أنوية و 16 مسارًا للوحات AM4.",
      en: "Budget 8-core, 16-thread upgrade option for Socket AM4 motherboards."
    },
    specs: [
      { key: "cores", label: { ar: "الأنوية والمسارات", en: "Cores / Threads" }, value: "8C / 16T", ltr: true },
      { key: "socket", label: { ar: "المقبس", en: "Socket" }, value: "AM4", ltr: true }
    ],
    faqs: SHARED_FAQS
  },
  {
    slug: "asus-tuf-b450-plus-gaming",
    name: "ASUS TUF B450-PLUS GAMING ATX Socket AM4 DDR4",
    brand: "ASUS",
    brandSlug: "asus",
    categorySlug: "boards",
    subCategorySlug: "asus-boards",
    condition: "Used",
    price: 3750,
    stockCount: 2,
    arrivedBucket: "today",
    contextPrices: { inBuild: 3500, alone: 3750 },
    photos: ["/kit-demo/mb-asus-b450.jpg"],
    summary: {
      ar: "لوحة أم ATX كاملة بمشتتات VRM قوية ومنفذ M.2 وأربعة شقوق ذاكرة DDR4.",
      en: "Full ATX AM4 motherboard featuring VRM heatsinks, M.2 NVMe slot, and 4× DDR4 DIMM slots."
    },
    specs: [
      { key: "form", label: { ar: "المقاس", en: "Form Factor" }, value: "ATX · AM4", ltr: true },
      { key: "ram", label: { ar: "شقوق الذاكرة", en: "Memory Slots" }, value: "4× DDR4 (Up to 128 GB)", ltr: true }
    ],
    faqs: SHARED_FAQS
  },
  {
    slug: "asrock-ab350m-pro4",
    name: "ASRock AB350M Pro4 Micro-ATX Socket AM4 DDR4",
    brand: "ASRock",
    brandSlug: "asrock",
    categorySlug: "boards",
    subCategorySlug: "asrock-boards",
    condition: "Used",
    price: 2350,
    stockCount: 1,
    arrivedBucket: "week",
    contextPrices: { inBuild: 2150, alone: 2350 },
    photos: ["/kit-demo/mb-asrock-ab350m.jpg"],
    summary: {
      ar: "لوحة Micro-ATX اقتصادية لمعالجات Ryzen بأربعة شقوق رام ومنفذي M.2.",
      en: "Compact Micro-ATX AM4 board with 4× DDR4 slots and dual M.2 headers."
    },
    specs: [
      { key: "form", label: { ar: "المقاس", en: "Form Factor" }, value: "Micro-ATX · AM4", ltr: true }
    ],
    faqs: SHARED_FAQS
  },
  {
    slug: "corsair-vengeance-lpx-16gb",
    name: "Corsair Vengeance LPX 16GB (2×8GB) DDR4 3200MHz C16",
    brand: "CORSAIR",
    brandSlug: "corsair",
    categorySlug: "memory",
    subCategorySlug: "ddr4",
    condition: "New",
    price: 1750,
    stockCount: 6,
    arrivedBucket: "today",
    contextPrices: { inBuild: 1650, alone: 1750 },
    photos: ["/kit-demo/ram-corsair-ddr4.jpg"],
    summary: {
      ar: "طقم ثنائي القناة بارتفاع منخفض متوافق مع جميع المبردات الهوائية الكبيرة.",
      en: "Low-profile dual-channel DDR4 3200MHz kit with aluminum heatspreaders."
    },
    specs: [
      { key: "cap", label: { ar: "السعة والتردد", en: "Capacity & Speed" }, value: "16 GB (2×8 GB) · DDR4-3200 CL16", ltr: true }
    ],
    faqs: SHARED_FAQS
  },
  {
    slug: "kingston-16gb-ddr4-2666",
    name: "Kingston 16GB (1×16GB) DDR4 2666MHz Desktop UDIMM",
    brand: "KINGSTON",
    brandSlug: "kingston",
    categorySlug: "memory",
    subCategorySlug: "ddr4",
    condition: "Used",
    price: 1350,
    stockCount: 4,
    arrivedBucket: "week",
    contextPrices: { inBuild: 1250, alone: 1350 },
    photos: ["/kit-demo/ram-16gb-ddr4.png"],
    summary: {
      ar: "شريحة 16GB واحدة تتيح الترقية لاحقًا إلى 32GB على اللوحات ثنائية الشقوق.",
      en: "Single 16GB DDR4 UDIMM module leaving your second slot free for a 32GB upgrade."
    },
    specs: [
      { key: "cap", label: { ar: "السعة والتردد", en: "Capacity & Speed" }, value: "16 GB · DDR4-2666", ltr: true }
    ],
    faqs: SHARED_FAQS
  },
  {
    slug: "samsung-980-pro-1tb",
    name: "Samsung 980 PRO 1TB PCIe 4.0 x4 NVMe M.2 2280 SSD",
    brand: "SAMSUNG",
    brandSlug: "samsung",
    categorySlug: "storage",
    subCategorySlug: "nvme-gen4",
    condition: "New",
    price: 4650,
    previousPrice: 4950,
    deal: true,
    stockCount: 5,
    arrivedBucket: "today",
    contextPrices: { inBuild: 4400, alone: 4650 },
    photos: ["/kit-demo/ssd-samsung-980pro.jpg"],
    summary: {
      ar: "سرعة قراءة تصل إلى 7000 MB/s مع ذاكرة DRAM مدمجة للأنظمة والمشاريع الثقيلة.",
      en: "Up to 7,000 MB/s sequential reads with onboard DRAM cache for OS and project drives."
    },
    specs: [
      { key: "read", label: { ar: "سرعة القراءة", en: "Sequential Read" }, value: "7,000 MB/s · PCIe 4.0 x4", ltr: true }
    ],
    faqs: SHARED_FAQS
  },
  {
    slug: "nvme-ssd-512gb",
    name: "NVMe PCIe Gen3 x4 M.2 2280 Solid State Drive 512GB",
    brand: "KINGSTON",
    brandSlug: "kingston",
    categorySlug: "storage",
    subCategorySlug: "nvme-gen3",
    condition: "New",
    price: 1550,
    stockCount: 7,
    arrivedBucket: "week",
    contextPrices: { inBuild: 1400, alone: 1550 },
    photos: ["/kit-demo/ssd-nvme.jpg"],
    summary: {
      ar: "وحدة تخزين M.2 سريعة لإقلاع النظام وتشغيل الألعاب الأساسية.",
      en: "Fast M.2 2280 NVMe boot and game drive."
    },
    specs: [
      { key: "cap", label: { ar: "السعة والواجهة", en: "Capacity & Bus" }, value: "512 GB · PCIe 3.0 x4", ltr: true }
    ],
    faqs: SHARED_FAQS
  },
  {
    slug: "cooler-master-hyper-212-evo",
    name: "Cooler Master Hyper 212 EVO 120mm PWM Tower CPU Cooler",
    brand: "COOLER MASTER",
    brandSlug: "cooler-master",
    categorySlug: "cooling",
    subCategorySlug: "single-tower",
    condition: "New",
    price: 1450,
    stockCount: 4,
    arrivedBucket: "week",
    contextPrices: { inBuild: 1300, alone: 1450 },
    photos: ["/kit-demo/cooler-hyper212.jpg"],
    summary: {
      ar: "مبرد برجي بأربعة أنابيب نحاسية ومروحة 120mm هادئة.",
      en: "4 direct-contact heatpipes with a quiet 120mm PWM fan."
    },
    specs: [
      { key: "fan", label: { ar: "المروحة والأنابيب", en: "Fan & Heatpipes" }, value: "120 mm PWM · 4 Heatpipes", ltr: true }
    ],
    faqs: SHARED_FAQS
  },
  {
    slug: "noctua-nh-d15",
    name: "Noctua NH-D15 Dual-Tower CPU Cooler (2× NF-A15 140mm PWM)",
    brand: "NOCTUA",
    brandSlug: "noctua",
    categorySlug: "cooling",
    subCategorySlug: "dual-tower",
    condition: "Used",
    price: 3900,
    stockCount: 1,
    arrivedBucket: "week",
    contextPrices: { inBuild: 3650, alone: 3900 },
    photos: ["/kit-demo/cooler-nh-d15.jpg"],
    summary: {
      ar: "مبرد ثنائي الأبراج بـ 6 أنابيب حرارية ومروحتين NF-A15 لمعالجات Ryzen 9 و Core i9.",
      en: "Flagship dual-tower heatsink with 6 heatpipes and dual NF-A15 140mm fans."
    },
    specs: [
      { key: "fan", label: { ar: "المراوح", en: "Fans" }, value: "2× 140 mm NF-A15 PWM", ltr: true }
    ],
    faqs: SHARED_FAQS
  },
  {
    slug: "seasonic-focus-gx-750",
    name: "Seasonic FOCUS GX-750 750W 80+ Gold Full Modular ATX PSU",
    brand: "SEASONIC",
    brandSlug: "seasonic",
    categorySlug: "power",
    subCategorySlug: "psu-modular",
    condition: "New",
    price: 5200,
    soldOut: true,
    stockCount: 0,
    arrivedBucket: "today",
    contextPrices: { inBuild: 4950, alone: 5200 },
    photos: ["/kit-demo/psu-modular.jpg"],
    summary: {
      ar: "مزود طاقة بالكابلات الكاملة المنفصلة بشهادة كفاءة 80+ Gold.",
      en: "Fully modular 750W 80+ Gold ATX power supply."
    },
    specs: [
      { key: "watt", label: { ar: "القدرة والكفاءة", en: "Output & Efficiency" }, value: "750 W · 80+ Gold Modular", ltr: true }
    ],
    faqs: SHARED_FAQS
  }
];

/** More catalog rows for the approval pages: same photos and spec sheets as a base item, own model, condition and price. */
type DemoVariant = readonly [slug: string, name: string, baseSlug: string, condition: "New" | "Used", price: number, previousPrice?: number, vramGb?: number];

const VARIANTS: readonly DemoVariant[] = [
  ["msi-rtx-3060-ti-ventus-2x", "MSI GeForce RTX 3060 Ti VENTUS 2X OC 8GB GDDR6", "msi-rtx-3070-ventus-3x", "Used", 11800, 12400, 8],
  ["gigabyte-rtx-3080-gaming-oc", "GIGABYTE GeForce RTX 3080 GAMING OC 12GB GDDR6X", "gigabyte-rtx-3090-eagle", "Used", 21900, undefined, 12],
  ["sapphire-rx-580-nitro", "SAPPHIRE NITRO+ Radeon RX 580 8GB GDDR5", "sapphire-rx-560-4gb", "Used", 3400, undefined, 8],
  ["amd-ryzen-5-5600x", "AMD Ryzen 5 5600X 6-Core 12-Thread 4.6GHz Socket AM4", "amd-ryzen-7-1800x", "Used", 4300, 4600],
  ["amd-ryzen-5-3600", "AMD Ryzen 5 3600 6-Core 12-Thread 4.2GHz Socket AM4", "amd-ryzen-7-1800x", "Used", 2950],
  ["amd-ryzen-7-7700x", "AMD Ryzen 7 7700X 8-Core 16-Thread 5.4GHz Socket AM5", "amd-ryzen-9-7900x", "New", 13900, 14500],
  ["msi-b550-gaming-plus", "MSI MAG B550 TOMAHAWK ATX Socket AM4 DDR4", "asus-tuf-b450-plus-gaming", "Used", 4300],
  ["gigabyte-b450m-ds3h", "GIGABYTE B450M DS3H Micro-ATX Socket AM4 DDR4", "asrock-ab350m-pro4", "Used", 1950],
  ["asus-prime-b650m", "ASUS PRIME B650M-A WIFI Micro-ATX Socket AM5 DDR5", "asus-tuf-b450-plus-gaming", "New", 6900, 7300],
  ["asrock-b450m-pro4", "ASRock B450M Pro4 Micro-ATX Socket AM4 DDR4", "asrock-ab350m-pro4", "Used", 2250],
  ["corsair-vengeance-32gb", "Corsair Vengeance LPX 32GB (2×16GB) DDR4 3200MHz C16", "corsair-vengeance-lpx-16gb", "New", 3300, 3500],
  ["kingston-fury-8gb", "Kingston FURY Beast 8GB DDR4 3200MHz Desktop UDIMM", "kingston-16gb-ddr4-2666", "Used", 650],
  ["corsair-vengeance-ddr5-32gb", "Corsair Vengeance 32GB (2×16GB) DDR5 6000MHz C36", "corsair-vengeance-lpx-16gb", "New", 5600, 5900],
  ["kingston-16gb-ddr4-3200", "Kingston FURY 16GB (2×8GB) DDR4 3200MHz Kit", "kingston-16gb-ddr4-2666", "Used", 1500],
  ["wd-blue-sn570-500gb", "WD Blue SN570 500GB PCIe Gen3 x4 NVMe M.2 SSD", "nvme-ssd-512gb", "New", 1350],
  ["samsung-970-evo-plus-1tb", "Samsung 970 EVO Plus 1TB PCIe 3.0 x4 NVMe M.2 SSD", "samsung-980-pro-1tb", "Used", 2400],
  ["kingston-nv2-1tb", "Kingston NV2 1TB PCIe 4.0 x4 NVMe M.2 SSD", "nvme-ssd-512gb", "New", 2650, 2850],
  ["crucial-p3-2tb", "Crucial P3 2TB PCIe Gen3 x4 NVMe M.2 SSD", "samsung-980-pro-1tb", "New", 4900],
  ["deepcool-ak400", "DeepCool AK400 120mm Single-Tower CPU Cooler", "cooler-master-hyper-212-evo", "New", 1150],
  ["arctic-freezer-34", "ARCTIC Freezer 34 eSports DUO 120mm CPU Cooler", "cooler-master-hyper-212-evo", "Used", 750],
  ["corsair-rm750e", "Corsair RM750e 750W 80+ Gold Fully Modular ATX PSU", "seasonic-focus-gx-750", "New", 4100, 4400],
  ["cooler-master-mwe-650", "Cooler Master MWE 650W 80+ Bronze ATX PSU", "seasonic-focus-gx-750", "Used", 1550]
];

function variantOf([slug, name, baseSlug, condition, price, previousPrice, vramGb]: DemoVariant): DemoItem {
  const base = BASE_ITEMS.find((item) => item.slug === baseSlug) ?? BASE_ITEMS[0]!;
  return {
    ...base,
    soldOut: false,
    slug,
    name,
    brand: name.split(" ")[0] ?? base.brand,
    brandSlug: (name.split(" ")[0] ?? base.brand).toLowerCase(),
    condition,
    price,
    previousPrice,
    deal: previousPrice !== undefined,
    stockCount: condition === "Used" ? 1 : 3,
    vramGb: vramGb ?? base.vramGb,
    contextPrices: { inBuild: Math.round(price * 0.97), withBoard: Math.round(price * 0.985), alone: price },
    arrivedBucket: previousPrice === undefined ? "week" : "today"
  };
}

export const DEMO_ITEMS: readonly DemoItem[] = [...BASE_ITEMS, ...VARIANTS.map(variantOf)];

/** One short spec line for cards: the first two spec values of the item's sheet. */
export function demoSpecLine(item: DemoItem): string | null {
  const values = item.specs.slice(1, 3).flatMap((spec) => (typeof spec.value === "string" ? [spec.value] : []));
  return values.length > 0 ? values.join(" · ") : null;
}

export const DEMO_BUNDLES: readonly DemoBundleTicket[] = [
  {
    id: "bundle-main-tuf",
    featured: true,
    title: {
      ar: "باندل ASUS TUF B450-PLUS + Ryzen 7 1800X + مبرد Hyper 212 EVO",
      en: "ASUS TUF B450-PLUS + Ryzen 7 1800X + Hyper 212 EVO Bundle"
    },
    tag: { ar: "عرض باندل", en: "Bundle offer" },
    endsAtLabel: { ar: "ينتهي 30 نوفمبر", en: "Ends 30 Nov" },
    photo: "/kit-demo/mb-asus-b450.jpg",
    secondaryPhotos: ["/kit-demo/cpu-ryzen7-1800x.jpg", "/kit-demo/cooler-hyper212.jpg"],
    basePrice: 6950,
    previousPrice: 7850,
    parts: [
      { name: "ASUS TUF B450-PLUS GAMING ATX AM4", condition: "Used", productSlug: "asus-tuf-b450-plus-gaming" },
      { name: "AMD Ryzen 7 1800X 8-Core 16-Thread", condition: "Used", productSlug: "amd-ryzen-7-1800x" },
      { name: "Cooler Master Hyper 212 EVO 120mm PWM", condition: "New", productSlug: "cooler-master-hyper-212-evo" }
    ],
    addons: [
      { id: "addon-nvme-512", name: { ar: "+ 512GB NVMe M.2 SSD", en: "+ 512GB NVMe M.2 SSD" }, price: 1400, defaultSelected: true },
      { id: "addon-corsair-16", name: { ar: "+ Corsair Vengeance 16GB (2×8) DDR4 3200", en: "+ Corsair Vengeance 16GB (2×8) DDR4 3200" }, price: 1650 }
    ]
  },
  {
    id: "bundle-am5-workstation",
    title: {
      ar: "باندل Ryzen 9 7900X (12C) + مبرد Noctua NH-D15",
      en: "Ryzen 9 7900X (12C) + Noctua NH-D15 Bundle"
    },
    tag: { ar: "باندل ريندر", en: "Workstation" },
    photo: "/kit-demo/cpu-ryzen9-7900x.jpg",
    basePrice: 19800,
    previousPrice: 20800,
    parts: [
      { name: "AMD Ryzen 9 7900X 12-Core AM5", condition: "Used", productSlug: "amd-ryzen-9-7900x" },
      { name: "Noctua NH-D15 Dual-Tower Cooler", condition: "Used", productSlug: "noctua-nh-d15" }
    ],
    addons: [
      { id: "addon-980pro", name: { ar: "+ Samsung 980 PRO 1TB Gen4 NVMe", en: "+ Samsung 980 PRO 1TB Gen4 NVMe" }, price: 4400 }
    ]
  },
  {
    id: "bundle-budget-am4",
    title: {
      ar: "باندل الترقية الاقتصادي: ASRock AB350M Pro4 + 16GB DDR4",
      en: "Budget Upgrade: ASRock AB350M Pro4 + 16GB DDR4"
    },
    tag: { ar: "ترقية اقتصادية", en: "Budget deal" },
    photo: "/kit-demo/mb-asrock-ab350m.jpg",
    basePrice: 3450,
    previousPrice: 3700,
    parts: [
      { name: "ASRock AB350M Pro4 Micro-ATX AM4", condition: "Used", productSlug: "asrock-ab350m-pro4" },
      { name: "Kingston 16GB DDR4 2666MHz UDIMM", condition: "Used", productSlug: "kingston-16gb-ddr4-2666" }
    ],
    addons: [
      { id: "addon-ssd-budget", name: { ar: "+ 512GB NVMe M.2 SSD", en: "+ 512GB NVMe M.2 SSD" }, price: 1400 }
    ]
  }
];

export const DEMO_BUDGET_BANDS: readonly DemoBudgetBand[] = [
  { id: "under-2k", label: { ar: "أقل من 2,000 ج.م", en: "Under 2,000 EGP" }, min: null, max: 2000, availableTotal: 42 },
  { id: "2k-5k", label: { ar: "2,000 – 5,000 ج.م", en: "2,000 – 5,000 EGP" }, min: 2000, max: 5000, availableTotal: 54 },
  { id: "5k-20k", label: { ar: "5,000 – 20,000 ج.م", en: "5,000 – 20,000 EGP" }, min: 5000, max: 20000, availableTotal: 67 },
  { id: "over-20k", label: { ar: "أكثر من 20,000 ج.م", en: "Over 20,000 EGP" }, min: 20000, max: null, availableTotal: 38 }
];

export const DEMO_READY_BUILDS: readonly DemoReadyBuild[] = [
  {
    code: "BLD-STARTER",
    title: { ar: "تجميعة البداية المكتبية والألعاب الخفيفة", en: "Starter Esports & Study Build" },
    usage: { ar: "مذاكرة وشغل وألعاب خفيفة", en: "Study, work & light esports" },
    badge: "cheapest",
    photo: "/kit-demo/pc-interior.jpg",
    cpu: "AMD Ryzen 7 1800X (8C / 16T)",
    gpu: "SAPPHIRE PULSE Radeon RX 560 4GB",
    board: "ASRock AB350M Pro4 Micro-ATX",
    ram: "Kingston 16GB DDR4 2666MHz",
    storage: "512GB PCIe Gen3 NVMe M.2",
    psu: "550W 80+ Certified ATX",
    price: 10900,
    previousPrice: 11600
  },
  {
    code: "BLD-GAMING-OC",
    title: { ar: "تجميعة الألعاب وصناعة المحتوى المتوازنة", en: "Balanced Gaming & Editing Rig" },
    usage: { ar: "ألعاب ومونتاج", en: "Gaming & video editing" },
    photo: "/kit-demo/pc-gaming.jpg",
    cpu: "AMD Ryzen 7 1800X + Hyper 212 EVO",
    gpu: "MSI GeForce RTX 4060 VENTUS 2X 8GB OC",
    board: "ASUS TUF B450-PLUS GAMING ATX",
    ram: "Corsair Vengeance LPX 16GB (2×8) 3200",
    storage: "Samsung 980 PRO 1TB PCIe 4.0 NVMe",
    psu: "650W 80+ Bronze ATX",
    price: 29400
  },
  {
    code: "BLD-STUDIO-ULTRA",
    title: { ar: "محطة الريندر والستريم الاحترافية", en: "Pro Render, AI & Streaming Station" },
    usage: { ar: "مونتاج ثقيل وستريم وريندر", en: "3D render, streaming & heavy production" },
    badge: "strongest",
    photo: "/kit-demo/pc-gaming.jpg",
    cpu: "AMD Ryzen 9 9950X (16C / 32T · AM5)",
    gpu: "AMD Radeon RX 7900 XT 20GB GDDR6",
    board: "X670E ATX PCIe 5.0 DDR5",
    ram: "32GB (2×16GB) DDR5 6000MHz CL30",
    storage: "Samsung 980 PRO 1TB PCIe 4.0 NVMe",
    psu: "Seasonic FOCUS GX-750 80+ Gold Modular",
    price: 84500,
    previousPrice: 87200
  }
];

export function buildDemoStorefront(locale: string): StorefrontData & { mapUrl: string } {
  const isAr = locale === "ar";
  return {
    storeName: isAr ? "محمد علي كمبيوتر ستور" : "Mohamed Ali Computer Store",
    announcementText: null,
    englishEnabled: true,
    contactLinks: [
      { platform: "WhatsApp", value: "+201021784472", showOnSite: true, showInFloatingButton: false },
      { platform: "Phone", value: "01021784472", showOnSite: true, showInFloatingButton: false },
      { platform: "Facebook", value: "https://www.facebook.com/", showOnSite: true, showInFloatingButton: false },
      { platform: "Instagram", value: "https://www.instagram.com/storemohamedali", showOnSite: true, showInFloatingButton: false }
    ],
    email: null,
    domain: "mohamedalistore.com",
    whatsAppHours: isAr ? "يوميًا 12 ظهرًا – 11 مساءً" : "Daily 12:00 PM – 11:00 PM",
    pickupAddress: isAr
      ? "الإسكندرية، سموحة، أمام بوابة نادي سموحة، شارع الأديب محمد زيتون، سوق الكمبيوتر، برج البركة، الدور الأول شمال السلم"
      : "Smouha Computer Market, opposite Smouha Club gate, Al-Adib Mohamed Zaitoun St., Al-Baraka Tower, 1st Floor, Alexandria",
    pickupEnabled: true,
    payment: {
      cash: true,
      instaPay: true,
      wallet: true
    },
    whatsAppTemplates: {
      general: "",
      product: "",
      build: "",
      order: "",
      warranty: ""
    },
    checkout: {
      guestCheckoutEnabled: true,
      minimumOrderAmount: 0,
      leadSources: [],
      depositThreshold: 0,
      depositPercent: 0,
      shippingPaidUpfront: false,
      instaPayAddress: null,
      walletNumber: null,
      transferInstructions: null,
      freeShippingMinimum: null
    },
    showSoldOut: true,
    warrantyEnabled: false,
    categories: DEMO_CATEGORIES,
    categoryTree: [],
    brands: DEMO_BRANDS.map((b) => ({ id: b.slug, name: b.name, slug: b.slug, logoStorageKey: null })),
    mapUrl: "https://maps.google.com/?q=Smouha+Computer+Market+Alexandria"
  };
}
