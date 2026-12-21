import { NextRequest, NextResponse } from 'next/server';

const destinations: Record<string, string> = {
  landing: '/', server: '/server', running: '/running', film: '/film',
  resume: '/resume', programming: '/programming', engineering: '/engineering',
};

export function proxy(request: NextRequest) {
  const target = request.nextUrl.clone();
  const pathname = target.pathname;
  if (pathname === '/vault' || pathname.startsWith('/vault/') ||
      ['/server.php', '/landing.php', '/running.php'].includes(pathname)) {
    return new NextResponse('Gone', { status: 410, headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain' } });
  }
  if (target.searchParams.has('page')) {
    const page = target.searchParams.get('page') ?? '';
    target.search = '';
    if (Object.hasOwn(destinations, page)) {
      target.pathname = destinations[page];
      return NextResponse.redirect(target, 308);
    }
    target.pathname = '/placeholder';
    return NextResponse.rewrite(target);
  }
  if (pathname === '/index.php') {
    target.pathname = '/';
    target.search = '';
    return NextResponse.redirect(target, 308);
  }
  return NextResponse.next();
}

export const config = { matcher: ['/', '/index.php', '/server.php', '/landing.php', '/running.php', '/vault', '/vault/:path*'] };
