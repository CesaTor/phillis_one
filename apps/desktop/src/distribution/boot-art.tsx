import './boot-art.css'

import { distributionLogo, distributionMark } from '.'

interface ProductBootArtProps {
  /** True while the loading overlay is leaving: the art fades and settles out. */
  leaving: boolean
}

/**
 * ReQurv One's loading art: the product mark inside a slow violet ring.
 *
 * It replaces upstream's wing behind `bootArtAllowed()`. The motion is decorative, so it stops
 * entirely under reduced motion; the overlay's own fade still carries the exit.
 */
export function ProductBootArt({ leaving }: ProductBootArtProps) {
  const mark = distributionMark() ?? distributionLogo()

  return (
    <div aria-hidden="true" className="requrv-boot-art" data-leaving={leaving ? 'true' : 'false'}>
      <svg className="requrv-boot-ring" focusable="false" viewBox="0 0 248 248">
        <defs>
          <linearGradient id="requrv-boot-ring-gradient" x1="20%" x2="80%" y1="0%" y2="100%">
            <stop offset="0%" stopColor="#bb4bff" />
            <stop offset="55%" stopColor="#aa28f5" />
            <stop offset="100%" stopColor="#67e8f9" />
          </linearGradient>
        </defs>
        <circle className="requrv-boot-ring-track" cx="124" cy="124" r="116" />
        <circle className="requrv-boot-ring-arc" cx="124" cy="124" r="116" />
        <circle className="requrv-boot-ring-pulse" cx="124" cy="124" r="116" />
      </svg>
      {mark ? (
        <img
          alt=""
          className="requrv-boot-mark"
          draggable={false}
          src={`${import.meta.env.BASE_URL}${mark}`}
        />
      ) : null}
    </div>
  )
}
