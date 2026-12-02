import './disco.css'

export function isDiscoEnabled() {
    return document.documentElement.dataset.disco === 'on'
}

export function setDiscoEnabled(enabled: boolean) {
    document.documentElement.dataset.disco = enabled ? 'on' : 'off'
}

export default function Disco() {
    return (
        <div className="disco" aria-hidden="true">
            <div className="disco-lights" />
            <div className="disco-hanger">
                <div className="disco-ball" />
            </div>
        </div>
    )
}
