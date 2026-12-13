import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowLeft, ExternalLink, Snowflake } from 'lucide-react';

const room = 'https://xuxufei12.github.io/christmas-parlour/';

export default function ParlourPage() {
  const [loading, setLoading] = useState(true);
  return (
    <main className="parlour">
      <nav aria-label="小屋导航">
        <Link to="/" state={{ fromParlour: true }} replace><ArrowLeft size={16} />返回小镇</Link>
        <a href="https://github.com/xuxufei12/christmas-parlour" target="_blank" rel="noopener noreferrer">
          松影平安夜 <small>by xuxufei12</small>
        </a>
        <a href={room} target="_blank" rel="noopener noreferrer">原站打开<ExternalLink size={14} /></a>
      </nav>
      {loading && <p role="status"><Snowflake size={22} /> 正在走进壁炉小屋…</p>}
      <iframe src={room} title="松影平安夜 · xuxufei12 的互动小屋"
        referrerPolicy="no-referrer" onLoad={() => setLoading(false)}
        sandbox="allow-scripts allow-same-origin allow-downloads allow-modals" allow="fullscreen" />
    </main>
  );
}
