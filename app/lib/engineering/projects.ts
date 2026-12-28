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

export const wiredTally: EngineeringProject = {
  slug: "open-tally",
  title: "Wired lights",
  summary: "Camera tally lights for the FanX livestreams.",
  description: "I wired four lights together so the cameras could share one USB connection.",
  images: [
    { src: "/assets/images/engineering/tally-wired.webp", alt: "Four wired tally lights on a desk, one red and one green", caption: "Testing all four lights together in July 2020." },
    { src: "/assets/images/engineering/tally-controller.webp", alt: "Gray Arduino enclosure with a USB cable at one end and an audio cable at the other", caption: "The Arduino plugs into the computer on one end and the first light on the other." },
    { src: "/assets/images/engineering/tally-obs.webp", alt: "Camera 1 live and camera 4 in preview in OBS, with the matching lights below the screen", caption: "Camera 1 is live and camera 4 is in preview." },
  ],
  models: [
    { label: "Camera light", src: "/assets/models/tally-light.glb", explode: true },
    { label: "Arduino enclosure", src: "/assets/models/tally-controller.glb", explode: true },
  ],
  links: [
    { label: "How the C# app works", href: "/programming?project=open-tally" },
    { label: "USB firmware and CAD", href: "https://github.com/mattv8/open-tally-usb-client" },
  ],
};

export const wirelessTally: EngineeringProject = {
  slug: "open-tally-wireless",
  title: "Wireless prototype",
  summary: "A Wi-Fi tally light for TallyArbiter.",
  description: "The prototype board has an LED at each corner.",
  images: [
    { src: "/assets/images/engineering/tally-board.webp", alt: "USB cable connected to the wireless prototype board with an LED at each corner", caption: "Testing the wireless board on USB power. The module in the middle is a TinyPICO Nano from Unexpected Maker." },
    { src: "/assets/images/engineering/tally-block-diagram.webp", alt: "Hand-drawn block diagram: a battery charging circuit, a latching power button, an ESP32, eight LEDs, USB-C and two 3.5 mm jacks", caption: "The block diagram from my 2021 spec." },
    { src: "/assets/images/engineering/tally-meter.webp", alt: "Multimeter probes touching the wireless board while a green LED is lit", caption: "Checking the voltage with the battery connected." },
    { src: "/assets/images/engineering/tally-red.webp", alt: "Red LED lit on the wireless prototype board", caption: "Testing the red LED." },
  ],
  models: [{ label: "Wireless prototype housing", src: "/assets/models/tally.glb", explode: true }],
  links: [{ label: "Wi-Fi client", href: "https://github.com/mattv8/open-tally-wifi-client" }],
};

export const projects: EngineeringProject[] = [
  { ...wiredTally, title: "OpenTally", page: "/engineering/open-tally" },
  {
    slug: "optical-inspection",
    title: "Optical inspection",
    summary: "Automated inspection of porous titanium parts.",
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
    assembly: "augment",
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
        alt: "Close-up of the steel tool's cup end holding a purple and red augment",
        caption: "The cup holds the augment in place as the clamp closes.",
      },
      {
        src: "/assets/images/engineering/augment-drawing.webp",
        alt: "Drawing of the clamp with the jaws open",
        caption: "Side view from my assembly drawing",
      },
    ],
  },
  {
    slug: "gap-balancing-sizer",
    title: "Gap Balancing Sizer",
    summary: "An instrument for sizing a knee replacement.",
    description:
      "After the surgeon cuts the femur and tibia to fit the implants, the space between the bones has to be set correctly (this is called gap balancing). A surgeon asked for an instrument that worked like another company's sizer but fit our knee system, so I designed this one to show both the implant size and the gap. I made two rounds of 3D-printed prototypes in 2017, and then a metal one.",
    page: "/engineering/gap-balancing-sizer",
    images: sizerPhotos,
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
        caption: "How the batch tool skips parts it's already converted",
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
        caption: "KiCad preview of the board layout",
      },
      {
        src: "/assets/images/engineering/garage-top.webp",
        alt: "Top-down KiCad render of the garage controller",
        caption: "Top view with the three relays along the right edge",
      },
      {
        src: "/assets/images/engineering/garage-outputs.webp",
        alt: "Diagram of ESP32 outputs connected to door, light and lock PhotoMOS relays",
        caption: "Relay outputs for the door, light and lock buttons",
      },
    ],
    links: [{ label: "Trace case study", href: "/programming?project=trace" }],
  },
  {
    slug: "surface-stands",
    title: "Laptop stands",
    summary: "Printed stands for Surface laptops.",
    description: "I designed and printed vertical stands for the Surface Laptop, Laptop Studio and Surface Book. They look pretty much the same from the front, but if you turn one sideways you can see where I changed the slot to fit the hinge. I made two versions for the Surface Book (one with a case and one without).",
    images: [
      { src: "/assets/images/engineering/stand-desk.webp", alt: "Surface laptop on a desk in a stand", caption: "Surface laptop on the desk" },
      { src: "/assets/images/engineering/stand-side.webp", alt: "End view of a vertical laptop stand", caption: "End view of the stand" },
      { src: "/assets/images/engineering/stand-laptop.webp", alt: "MacBook in a vertical laptop stand", caption: "I also tried the stand with a MacBook." },
    ],
    models: [
      { label: "Surface Laptop", src: "/assets/models/stand.glb" },
      { label: "Surface Laptop Studio", src: "/assets/models/studio.glb" },
      { label: "Surface Book", src: "/assets/models/book.glb" },
      { label: "Surface Book with case", src: "/assets/models/book-case.glb" },
    ],
    links: [{ label: "Stand print files on Thingiverse", href: "https://www.thingiverse.com/thing:4847172" }],
  },
  {
    slug: "treadmill-controller",
    title: "Treadmill controller",
    summary: "An Arduino controller and housing for a treadmill.",
    description: "I wanted to control the treadmill with three buttons (faster, slower and stop), so I wrote an Arduino sketch to read the buttons and send a speed signal to the motor controller. Holding a button down changes the speed in bigger steps. I designed the enclosure in two pieces so the buttons and display mount in the lid.",
    images: [
      { src: "/assets/images/engineering/treadmill-finished.webp", alt: "Finished black treadmill controller with a four-digit display above red, yellow and turquoise buttons", caption: "The finished controller in its 3D-printed case" },
      { src: "/assets/images/engineering/treadmill-inside.webp", alt: "Open case showing the switches, display and controller board wired together", caption: "I fit all the electronics in the lid." },
      { src: "/assets/images/engineering/treadmill-wiring.webp", alt: "Close-up of the white breadboard and jumper wires beside the display", caption: "The breadboard and resistors inside the case" },
      { src: "/assets/images/engineering/treadmill-buttons.webp", alt: "Three colored buttons and a display laid out on a table", caption: "Buttons and display" },
      { src: "/assets/images/engineering/treadmill-bench.webp", alt: "Working display connected to a breadboard", caption: "Display on the breadboard" },
    ],
    models: [{ label: "Controller housing", src: "/assets/models/treadmill.glb", explode: true }],
  },
  {
    slug: "sony-remote",
    title: "Camera boom controller",
    page: "/engineering/sony-remote",
    summary: "Joystick controls for a Sony camera and MōVI gimbal.",
    description: "I built a controller for zoom, focus, pan and tilt at the other end of a camera boom.",
    images: [
      { src: "/assets/images/engineering/sony-gimbal.webp", alt: "JST connector on the Freefly MōVI M10 gimbal", caption: "The connection I planned to use for the controller." },
    ],
  },
  {
    slug: "other-builds",
    title: "Other builds",
    summary: "A UniFi reader mount and a blender part.",
    description:
      "The stock bracket for the UniFi G3 Reader Pro didn't angle the reader far enough, so I designed a steeper wedge for my former colleagues at Webguy. It's installed at Intermountain Christian School (one of my former IT clients). I made the print files for three angles: 45°, 55° and 65°. I also printed a replacement threaded base for a blender.",
    images: [
      {
        src: "/assets/images/engineering/reader-mount.webp",
        alt: "UniFi G3 Reader Pro on a black printed wedge",
        caption: "Angled UniFi reader mount",
      },
      {
        src: "/assets/images/engineering/reader-rear.webp",
        alt: "Cable opening and mounting holes on the back of the UniFi wedge",
        caption: "Back of the reader mount",
      },
      { src: "/assets/images/engineering/blender-pair.webp", alt: "White printed threaded blender base beside the clear original", caption: "Printed base beside the original" },
      { src: "/assets/images/engineering/blender-installed.webp", alt: "Assembled blender with the printed base installed", caption: "The assembled blender" },
    ],
    models: [
      { label: "45° wedge", src: "/assets/models/unifi-45.glb" },
      { label: "55° wedge", src: "/assets/models/unifi-55.glb" },
      { label: "65° wedge", src: "/assets/models/unifi-65.glb" },
    ],
    links: [{ label: "UniFi wedge on Thingiverse", href: "https://www.thingiverse.com/thing:7293263" }],
  },
];
