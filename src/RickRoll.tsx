export function isRickRollEnabled() {
    return document.documentElement.dataset.rickRoll === 'on'
}

export function setRickRollEnabled(enabled: boolean) {
    document.documentElement.dataset.rickRoll = enabled ? 'on' : 'off'
}

export default function RickRoll() {
    return <img className="rick-roll" src="https://media.tenor.com/4YCgHLAsE3UAAAAi/rick-roll.gif" alt="" loading="lazy" decoding="async" />
}
