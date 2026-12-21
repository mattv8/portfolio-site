export type EngineeringProject = {
  slug: string;
  title: string;
  summary: string;
  description: string;
  images: { src: string; alt: string; caption: string }[];
  links?: { label: string; href: string }[];
};

export const projects: EngineeringProject[] = [
  {
    slug: "open-tally",
    title: "OpenTally",
    summary: "Camera on-air cues for live production.",
    description:
      "I built lights that tell camera operators when their camera is live. My Windows app sends cues from OBS or TallyArbiter over USB. For the wireless version, I used an ESP32 to connect directly to TallyArbiter and designed a custom board and printed housing.",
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
    summary: "Automated inspection of porous titanium parts.",
    description:
      "I built a fixture to measure porous titanium samples that inspectors used to check by eye under a microscope. I paired a Cognex camera with custom infrared lighting and an Arduino Mega. Three appraisers measured six parts to check how consistently the system performed.",
    images: [
      {
        src: "/assets/images/engineering/inspection-result.webp",
        alt: "The inspection screen shows PASS over a magnified grid of openings in the sample",
        caption: "The camera measures strut diameters and the area of each opening.",
      },
      {
        src: "/assets/images/engineering/inspection-sample.webp",
        alt: "Square titanium sample in the recessed tray below the screen",
        caption: "Porous titanium sample",
      },
      {
        src: "/assets/images/engineering/inspection-cad.webp",
        alt: "Blue printed housing held beside the CAD assembly on screen",
        caption: "Comparing a printed prototype with the Creo model",
      },
      {
        src: "/assets/images/engineering/inspection-unit.webp",
        alt: "Enclosed inspection fixture with its touchscreen and sample tray",
        caption: "Inspection unit",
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
    slug: "femoral-hammer-plate",
    title: "Femoral hammer plate",
    summary: "A printed plate shown on a bone model.",
    description:
      "This 3D-printed prototype shows how the femoral hammer plate sits on the end of a model femur. The side view shows the clearance around the curved surface.",
    images: [
      {
        src: "/assets/images/engineering/plate-side.webp",
        alt: "Side view of the blue femoral hammer plate on a bone model",
        caption: "Plate on the bone model, side view",
      },
      {
        src: "/assets/images/engineering/plate-front.webp",
        alt: "Front view of the blue femoral hammer plate on a bone model",
        caption: "Plate on the bone model, front view",
      },
    ],
  },
  {
    slug: "other-builds",
    title: "Other builds",
    summary: "A reader mount and a printed knob.",
    description:
      "I printed a wedge to change the angle of a UniFi reader. A second project compares a printed knob with its metal counterpart, both loose and fitted to the instruments.",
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
      {
        src: "/assets/images/engineering/knob-comparison.webp",
        alt: "Printed knob next to its metal counterpart",
        caption: "Printed knob and metal counterpart",
      },
      {
        src: "/assets/images/engineering/knob-fit.webp",
        alt: "Printed knob fitted in place",
        caption: "Knob fitted in place",
      },
    ],
  },
];
