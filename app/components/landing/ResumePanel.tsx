export function ResumePanel({ textColor = 'white' }: { textColor?: 'white' | 'black' }) {
  const dividerStyle = { border: `1.5px solid ${textColor}`, margin: '10pt 0' };
  return <div id="resume-content" style={{ color: textColor }}>
    <div style={{ textAlign: 'center' }}>
      <h1 style={{ marginTop: 10, marginBottom: 5 }}>Matthew P. Visnovsky</h1>
      <h2 style={{ margin: 0 }}>
        <a href="mailto:matt%40visnovsky.us?subject=Film%20Resume" target="_blank" rel="noopener noreferrer">matt⟬at⟭visnovsky.us</a> |{' '}
        <a href="https://visnovsky.us">https://visnovsky.us</a>
      </h2>
      <h2><a href="https://www.linkedin.com/in/mattvisnovsky" target="_blank" rel="noopener noreferrer">https://www.linkedin.com/in/mattvisnovsky</a></h2>
    </div>
    <div data-divider style={dividerStyle} />
    <p style={{ fontFamily: 'Calibri, sans-serif', fontSize: '12.5pt', margin: '4pt 20pt' }}>
      I&apos;m an experienced Digital Infrastructure Architect with a background in engineering, technology, and project management. My journey began as a Product Development Engineer at Ortho Development, where I honed my problem-solving skills and developed a passion for tackling complex challenges. With extensive experience in software development, full-stack engineering, and a keen interest in web development and systems administration, I currently serve as an IT Manager.
      <br /><br />
      In my role, I lead a talented team, overseeing full-stack web development projects and managing a diverse portfolio of active IT contracts. I&apos;m deeply involved in implementing cutting-edge strategies like continuous integration (CI) and continuous deployment (CD) to ensure the robustness and longevity of our solutions. Additionally, I provide top-tier helpdesk support and specialize in crafting resilient network designs, optimizing digital infrastructures for peak performance.
      <br /><br />
      Beyond my professional commitments, I&apos;m passionate about contributing to open-source projects and staying abreast of the latest advancements in hardware planning, network optimization, remote administration, network security, and software development. My dedication to continuous learning and innovation drives me to excel in every endeavor.
      <br /><br />
      I&apos;m excited about the prospect of bringing my expertise in Engineering, Linux, software development, project management, Site Reliability, and DevOps to your team. Let&apos;s connect and explore how I can help enhance your organization&apos;s reliability and performance.
    </p>
    <div data-divider style={dividerStyle} />
  </div>;
}
