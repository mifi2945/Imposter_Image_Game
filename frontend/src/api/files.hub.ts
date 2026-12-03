import { send } from "./hub";
import { getServiceUrls } from "./service-urls";

export interface UploadAnswerImageRequest {
    file: File;
    lobbyId: string;
    round: number;
}

export interface UploadedImage {
    image_key: string;
}

export function getAnswerImageUrl(imageKey: string) {
    return `${getServiceUrls().files}/files/${encodeURIComponent(imageKey)}`;
}

export async function uploadAnswerImage({ file, lobbyId, round }: UploadAnswerImageRequest) {
    const body = new FormData();
    body.append("file", file, file.name);
    body.append("lobby_id", lobbyId);
    body.append("round", String(round));

    return send<UploadedImage>({
        baseUrl: getServiceUrls().files,
        endpoint: "/files/",
        method: "POST",
        body,
    });
}
