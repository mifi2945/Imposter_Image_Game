export interface ServiceUrls {
    accounts: string;
    chat: string;
    files: string;
    lobby: string;
    orchestrator: string;
    questions: string;
}

const localServiceUrls: ServiceUrls = {
    accounts: "http://127.0.0.1:8000",
    chat: "http://127.0.0.1:8006",
    files: "http://127.0.0.1:8003",
    lobby: "http://127.0.0.1:8004",
    orchestrator: "http://127.0.0.1:8002",
    questions: "http://127.0.0.1:8005",
};

function getProductionServiceUrls(): ServiceUrls {
    const apiBase = `${window.location.origin}/api`;
    return {
        accounts: `${apiBase}/accounts`,
        chat: `${apiBase}/chat`,
        files: `${apiBase}/files`,
        lobby: `${apiBase}/lobby`,
        orchestrator: `${apiBase}/orchestrator`,
        questions: `${apiBase}/questions`,
    };
}

export function getServiceUrls(): ServiceUrls {
    return import.meta.env.DEV ? localServiceUrls : getProductionServiceUrls();
}
