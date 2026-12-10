import { Page } from '../ui/page'
import { ResultView } from '../ui/result'

export default function Fallback({ retry }: { retry: () => void }) {
  return (
    <Page title='页面出了点问题'>
      <ResultView kind='error' action={{ label: '重试', onClick: retry }} />
    </Page>
  )
}
