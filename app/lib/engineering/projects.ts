export type EngineeringProject = {
  slug: string;
  title: string;
  summary: string;
  description: string;
  images: { src: string; alt: string; caption: string }[];
  links?: { label: string; href: string }[];
  page?: string;
};

export const projects: EngineeringProject[] = [
  {
    slug: "open-tally",
    title: "OpenTally",
    summary: "Camera on-air cues for live production.",
    description:
      "I built lights that tell camera operators when their camera is live (these are called tally lights). My Windows app sends cues from OBS or TallyArbiter over USB. For the wireless version, I used an ESP32 to connect directly to TallyArbiter and designed a custom board and printed housing.",
    images: [
      {
        src: "/assets/images/engineering/tally-board.webp",
        alt: "USB cable connected to a square board with an LED at each corner",
        caption: "Bench test with USB power",
      },
      {
        src: "/assets/images/engineering/tally-meter.webp",
        alt: "Multimeter probes touching the board while a green LED is lit",
        caption: "Testing the tally hardware",
      },
      {
        src: "/assets/images/engineering/tally-red.webp",
        alt: "OpenTally light illuminated red",
        caption: "Testing the red on-air signal",
      },
    ],
    links: [
      { label: "OpenTally repository", href: "https://github.com/mattv8/open-tally" },
      { label: "Wi-Fi client", href: "https://github.com/mattv8/open-tally-wifi-client" },
      { label: "USB client", href: "https://github.com/mattv8/open-tally-usb-client" },
      { label: "Watch the video", href: "https://www.youtube.com/watch?v=zPsItWoxoUQ" },
    ],
  },
  {
    slug: "optical-inspection",
    title: "Optical inspection",
    summary: "Automated inspection of porous titanium parts. Full write-up.",
    description:
      "I designed and built a fixture that inspects 3D-printed porous titanium with a camera.",
    page: "/engineering/optical-inspection",
    images: [
      {
        src: "/assets/images/engineering/inspection-finished.webp",
        alt: "Finished inspection fixture with a touchscreen, a sample door and one button",
        caption: "The finished fixture, November 2018",
      },
    ],
  },
  {
    slug: "augment-assembly-tool",
    title: "Augment Assembly Tool",
    summary: "A hand clamp for assembling knee implants.",
    description:
      "I designed this tool to help surgeons attach augments (metal spacers) to a revision knee implant. It works like a clamp, and it applies even pressure until the augment snaps into place. I 3D printed the first one to check the design, and the final version is stainless steel.",
    images: [
      {
        src: "/assets/images/engineering/augment-finished.webp",
        alt: "Stainless steel hand clamp with a purple and red cup on one jaw",
        caption: "Finished tool, May 2017",
      },
      {
        src: "/assets/images/engineering/augment-prototype.webp",
        alt: "Blue 3D-printed prototype of the hand clamp",
        caption: "3D-printed prototype, January 2017",
      },
    ],
  },
  {
    slug: "gap-balancing-sizer",
    title: "Gap Balancing Sizer",
    summary: "An instrument for sizing a knee replacement.",
    description:
      "I designed this instrument to measure the size of the femur and the gap between the bones during a knee replacement. This is a 3D-printed prototype on a model femur.",
    images: [
      {
        src: "/assets/images/engineering/gap-balancing-sizer-side.webp",
        alt: "Side view of the blue Gap Balancing Sizer on a femoral bone model",
        caption: "Sizer on the bone model, side view",
      },
      {
        src: "/assets/images/engineering/gap-balancing-sizer-front.webp",
        alt: "Front view of the blue Gap Balancing Sizer on a femoral bone model",
        caption: "Sizer on the bone model, front view",
      },
    ],
  },
  {
    slug: "porous-structure-tools",
    title: "Porous structure tools",
    summary: "Software for 3D-printed porous titanium.",
    description:
      "Porous titanium gives bone something to grow into. My colleague Anthony Sanders wrote the code that generates the structure, and I wrote a MATLAB tool that runs it on a whole folder of parts and skips any that are already converted. I also wrote image analysis scripts to check how consistently the structure printed.",
    images: [
      {
        src: "/assets/images/engineering/porous-print.webp",
        alt: "Hand holding a blue plastic model of a porous structure made of many small open cells",
        caption: "Enlarged plastic model of the structure",
      },
      {
        src: "/assets/images/engineering/porous-batch-tool.webp",
        alt: "Diagram of the batch tool: pick a folder, find the parts, skip finished ones, convert the rest",
        caption: "Simplified diagram of the batch tool",
      },
    ],
  },
  {
    slug: "garage-controller",
    title: "Garage door controller",
    summary: "A compact controller board in progress.",
    description:
      "I’m designing a four-layer board in Trace to control the garage door, light and lock. Each function has its own PhotoMOS relay driven by the ESP32. The board measures 40 × 30 mm and is still in design.",
    images: [
      {
        src: "/assets/images/engineering/garage-board.webp",
        alt: "Front view of the garage controller board design",
        caption: "KiCad preview of the draft layout. The ESP32 footprint is visible without its 3D model.",
      },
      {
        src: "/assets/images/engineering/garage-top.webp",
        alt: "Top-down KiCad render of the garage controller",
        caption: "Top view with the three relays along the right edge",
      },
      {
        src: "/assets/images/engineering/garage-outputs.webp",
        alt: "Diagram of ESP32 outputs connected to door, light and lock PhotoMOS relays",
        caption: "Simplified relay output diagram",
      },
    ],
  },
  {
    slug: "other-builds",
    title: "Other builds",
    summary: "An angled mount for a UniFi reader.",
    description:
      "I designed and printed a wedge that changes the angle of a UniFi reader.",
    images: [
      {
        src: "/assets/images/engineering/reader-mount.webp",
        alt: "UniFi reader on a printed angled mount",
        caption: "Angled UniFi reader mount",
      },
      {
        src: "/assets/images/engineering/reader-rear.webp",
        alt: "Rear of the UniFi reader mount",
        caption: "Rear of the reader mount",
      },
    ],
  },
];
