import type { EngineeringProject } from '@/types/project';

export type { EngineeringProject } from '@/types/project';

export const OPTICAL_INSPECTION_HERO_PHOTO = {
  name: 'inspection-finished',
  width: 1200,
  height: 1400,
  alt: 'Finished inspection fixture with a touchscreen, a sample door and one button',
  caption: 'The finished fixture, November 2018',
};

export const sizerPhotos = [
  {
    src: "/assets/images/engineering/gap-balancing-sizer-side.webp",
    width: 787, height: 669,
    alt: "Side view of the blue Gap Balancing Sizer on a femoral bone model",
    caption: "Sizer on the bone model, side view",
  },
  {
    src: "/assets/images/engineering/gap-balancing-sizer-front.webp",
    width: 660, height: 880,
    alt: "Front view of the blue Gap Balancing Sizer on a femoral bone model",
    caption: "Sizer on the bone model, front view",
  },
  {
    src: "/assets/images/engineering/gap-balancing-sizer-prototype.webp",
    width: 1200, height: 1600,
    alt: "Hand holding the blue 3D-printed Gap Balancing Sizer prototype",
    caption: "3D-printed prototype, May 2017",
  },
  {
    src: "/assets/images/engineering/sizer-print.webp",
    width: 1189, height: 1100,
    alt: "Blue printed sizer standing on its base with the arm extended",
    caption: "The prototype from the other side, May 2017",
  },
];

export const projects: EngineeringProject[] = [
  {
    slug: "open-tally",
    title: "OpenTally",
    summary: "Camera on-air cues for live production.",
    description:
      "I built OpenTally around 2020 for the FanX livestreams, so presenters could tell which camera was live (tally lights are the red lights on top of each camera). The systems you could buy were all expensive at the time, so I wrote my own C# app and designed the wired lights and their C++ firmware. It works with TallyArbiter, an open-source project by Joseph Adams that I also contributed to. I started a wireless version on a custom board, but I ran out of time and money before I finished it. Cheaper systems have come out since, but I'd still like to do more with TallyArbiter.",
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
        src: `/assets/images/engineering/${OPTICAL_INSPECTION_HERO_PHOTO.name}.webp`,
        alt: OPTICAL_INSPECTION_HERO_PHOTO.alt,
        caption: OPTICAL_INSPECTION_HERO_PHOTO.caption,
      },
    ],
  },
  {
    slug: "augment-assembly-tool",
    title: "Augment Assembly Tool",
    summary: "A hand clamp for assembling knee implants.",
    description:
      "Augments are metal spacers that snap onto the tibial and femoral parts of a knee implant. We needed a way to install them for the second version of our knee system, so I modeled this clamp on a tool we already had for patella implants. The cup holds the augment in place while the clamp applies even pressure. I 3D printed the first one in January 2017 to check the fit. By May we had a stainless steel version.",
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
      {
        src: "/assets/images/engineering/augment-detail.webp",
        alt: "Close-up of the steel tool's cup end holding a purple and red augment, with the engraving hidden",
        caption: "The cup end of the finished tool. The engraving is hidden.",
      },
      {
        src: "/assets/images/engineering/augment-drawing.webp",
        alt: "Simplified illustration of the augment assembly tool",
        caption: "Side view from my assembly drawing, with the engraving removed",
      },
    ],
  },
  {
    slug: "gap-balancing-sizer",
    title: "Gap Balancing Sizer",
    summary: "An instrument for sizing a knee replacement.",
    description:
      "After the surgeon cuts the femur and tibia to fit the implants, the space between the bones has to be set correctly (this is called gap balancing). A surgeon asked for an instrument that worked like another company's sizer but fit our knee system, so I designed this one to show both the implant size and the gap. I made two rounds of 3D-printed prototypes in 2017, and then a metal one.",
    images: sizerPhotos,
    links: [{ label: "Read the sizer write-up", href: "/engineering/gap-balancing-sizer" }],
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
      {
        src: "/assets/images/engineering/porous-sample.webp",
        alt: "Hand holding a porous metal sample",
        caption: "A porous metal sample",
      },
    ],
    links: [
      { label: "Optical inspection", href: "/engineering/optical-inspection" },
      { label: "Machine vision software", href: "/programming/machine-vision" },
    ],
  },
  {
    slug: "garage-controller",
    title: "Garage door controller",
    summary: "Home Assistant control for my garage door.",
    description:
      "This one is just for fun. The remotes that came with my opener are spotty, and I couldn't find anything that connects it to Home Assistant, so I built a wireless controller I can run from the Home Assistant app on my phone. The working version uses a TinyPICO that presses the door, light and lock buttons through three isolated switches. I'm also designing a custom four-layer board for it in Trace, a circuit design tool I built on KiCad.",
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
    links: [{ label: "Trace case study", href: "/programming?project=trace" }],
  },
  {
    slug: "other-builds",
    title: "Other builds",
    summary: "An angled mount for a UniFi doorbell.",
    description:
      "My former colleagues at Webguy needed a steeper mount for a UniFi Protect doorbell camera, so I designed and printed this wedge. It's installed at Intermountain Christian School, one of my former IT clients.",
    images: [
      {
        src: "/assets/images/engineering/reader-mount.webp",
        alt: "UniFi doorbell camera on a printed angled mount",
        caption: "Angled doorbell mount",
      },
      {
        src: "/assets/images/engineering/reader-rear.webp",
        alt: "Rear of the printed doorbell mount",
        caption: "Rear of the doorbell mount",
      },
    ],
  },
];
