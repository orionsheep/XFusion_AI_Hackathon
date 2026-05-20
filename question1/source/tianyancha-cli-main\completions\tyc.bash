# Bash completion for tyc
# Install:
#   source <(tyc --completion bash)
# Or:
#   cp completions/tyc.bash /etc/bash_completion.d/tyc
_tyc_completion() {
    local cur prev words cword
    _init_completion || return

    local TOP="auth version endpoints search company equity annual judicial history ip listed business dev news human group similar monitor batch raw dossier"
    local AUTH="set check clear whoami rights sys-config"
    local SEARCH="suggest company filters"
    local COMPANY="detail base info snapshot realtime peer atlas phones pv suspected banner"
    local EQUITY="shareholders branches invest control actual beneficiary change contribution stock-change reg-capital"
    local ANNUAL="all list detail"
    local JUDICIAL="case court-notice court-register court-announcement lawsuit litigation analysis lawsuit-stat case-num case-amount case-trends case-identity case-type case-reason case-location"
    local HISTORY="commerce staff holders officer foreign-invest lawsuit court-register hearing executed human-legal human-holder human-officer human-positions"
    local IP="patent trademark trademark-doc software copyright icp patent-stat trademark-stat"
    local LISTED="base stock-basic stock-trend sec-basic corp-basic corp-contact corp-index top10 holding bonus core-theme equity-change issue share-structure senior-stat senior senior-all announcement ann-stat prospectus guarantee illegal financial financial-analysis pledge-trend pledge-ratio pledge-shareholder pledge-detail"
    local BUSINESS="license license-history recruit recruit-stat weibo wechat bid check product-qc cert-qc double-check tax-credit taxpayer certificate cert-detail cert-chart cert-menu land purchase-land import-export standard ranking ranking-human announcement-report supply client debt-credit"
    local DEV="financing team competitor investor business-line science-tech honor"
    local NEWS="list hot sentiment-ratio sentiment-trend related-top human flash"
    local HUMAN="detail risk partner office analysis employment"
    local GROUP="tags list"
    local SIMILAR="same-phone similar industry city related new hot"
    local MONITOR="state check dynamic brief focus-list visitors"
    local BATCH="record-list record-detail state example excel-list match dim-info export-fields"
    local RAW="get post"
    local DOSSIER="company human risk"
    local COMMON_FLAGS="--token --tycid --fmt --chart --png --verbose --debug --rate --timeout --retries --page-num --page-size"

    case $cword in
        1) COMPREPLY=($(compgen -W "$TOP" -- "$cur")) ;;
        2)
            case "${words[1]}" in
                auth) COMPREPLY=($(compgen -W "$AUTH" -- "$cur")) ;;
                search) COMPREPLY=($(compgen -W "$SEARCH" -- "$cur")) ;;
                company) COMPREPLY=($(compgen -W "$COMPANY" -- "$cur")) ;;
                equity) COMPREPLY=($(compgen -W "$EQUITY" -- "$cur")) ;;
                annual) COMPREPLY=($(compgen -W "$ANNUAL" -- "$cur")) ;;
                judicial) COMPREPLY=($(compgen -W "$JUDICIAL" -- "$cur")) ;;
                history) COMPREPLY=($(compgen -W "$HISTORY" -- "$cur")) ;;
                ip) COMPREPLY=($(compgen -W "$IP" -- "$cur")) ;;
                listed) COMPREPLY=($(compgen -W "$LISTED" -- "$cur")) ;;
                business) COMPREPLY=($(compgen -W "$BUSINESS" -- "$cur")) ;;
                dev) COMPREPLY=($(compgen -W "$DEV" -- "$cur")) ;;
                news) COMPREPLY=($(compgen -W "$NEWS" -- "$cur")) ;;
                human) COMPREPLY=($(compgen -W "$HUMAN" -- "$cur")) ;;
                group) COMPREPLY=($(compgen -W "$GROUP" -- "$cur")) ;;
                similar) COMPREPLY=($(compgen -W "$SIMILAR" -- "$cur")) ;;
                monitor) COMPREPLY=($(compgen -W "$MONITOR" -- "$cur")) ;;
                batch) COMPREPLY=($(compgen -W "$BATCH" -- "$cur")) ;;
                raw) COMPREPLY=($(compgen -W "$RAW" -- "$cur")) ;;
                dossier) COMPREPLY=($(compgen -W "$DOSSIER" -- "$cur")) ;;
                endpoints) COMPREPLY=($(compgen -W "--category --search" -- "$cur")) ;;
            esac
            ;;
        *)
            case "$cur" in
                --fmt=*|-fmt=*) COMPREPLY=($(compgen -W "json pretty md csv tsv yaml raw" -- "${cur#*=}")) ;;
                --chart=*) COMPREPLY=($(compgen -W "ascii png html" -- "${cur#*=}")) ;;
                --*) COMPREPLY=($(compgen -W "$COMMON_FLAGS" -- "$cur")) ;;
                -*) COMPREPLY=($(compgen -W "$COMMON_FLAGS -v" -- "$cur")) ;;
            esac
            ;;
    esac
}
complete -F _tyc_completion tyc
