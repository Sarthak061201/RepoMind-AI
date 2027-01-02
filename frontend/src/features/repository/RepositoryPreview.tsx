import { useState } from 'react'
import { ArrowUpRight, Check, Copy } from 'lucide-react'
import { External } from '../../components/Navigation'
import type { RepositoryIdentity } from '../../utils/githubUrl'

interface Props {
  identity: RepositoryIdentity
  onClear: () => void
}

export function CopyUrl({ url }: { url: string }) {
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle')

  async function copyUrl() {
    try {
      await navigator.clipboard.writeText(url)
      setCopy('copied')
    } catch {
      setCopy('failed')
    }
  }

  return <>
    <button type="button" className="button" onClick={copyUrl}>
      {copy === 'copied' ? <Check size={15} /> : <Copy size={15} />}
      {copy === 'copied' ? 'Copied' : 'Copy URL'}
    </button>
    <span role="status" className={copy === 'failed' ? 'w-full' : 'sr-only'}>
      {copy === 'failed' && <>Clipboard unavailable. Copy manually <code className="select-all">{url}</code></>}
      {copy === 'copied' && 'URL copied to clipboard.'}
    </span>
  </>
}

export function RepositoryPreview({ identity, onClear }: Props) {
  return <section className="identity" aria-label="Repository identity preview">
    <dl>
      <div><dt>Repository</dt><dd>{identity.name}</dd></div>
      <div><dt>Owner</dt><dd>{identity.owner}</dd></div>
      <div><dt>Source</dt><dd>GitHub</dd></div>
      <div><dt>URL format</dt><dd className="text-mint">Valid</dd></div>
    </dl>
    <code className="select-all">{identity.url}</code>
    <div className="flex flex-wrap gap-2">
      <CopyUrl url={identity.url} />
      <External href={identity.url} className="button">Open on GitHub <ArrowUpRight size={16} /></External>
      <button type="button" className="button" onClick={onClear}>Clear</button>
    </div>
    <p className="mt-3">Only the URL format is verified in this preview.</p>
  </section>
}
