import type { Result } from '@/utils/result'

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH'

export interface HttpRequest {
  method: HttpMethod
  path: string
  headers: Record<string, string>
  body?: string
}

export interface HttpResponse {
  status: number
  headers: Record<string, string>
  body: string
}

export interface HttpPort {
  send(req: HttpRequest): Promise<Result<HttpResponse>>
}

export interface KeyValueStore {
  get(key: string): Promise<string | null>
  set(key: string, value: string): Promise<void>
  remove(key: string): Promise<void>
}

export type Clock = () => number
export type Wait = (milliseconds: number) => Promise<void>

export type Bytes = Uint8Array<ArrayBuffer>
export type VerifySignature = (signature: Bytes, transcript: string) => Promise<boolean>

export interface SessionCipher {
  encrypt(iv: Bytes, plaintext: Bytes, aad: string): Promise<Result<Bytes>>
  decrypt(iv: Bytes, ciphertext: Bytes, aad: string): Promise<Result<Bytes>>
}

export interface CryptoPort {
  randomBytes(length: number): Bytes
  utf8Encode(text: string): Bytes
  utf8Decode(bytes: Bytes): string
  importVerifier(spki: Bytes): Promise<VerifySignature>
  createExchange(): Promise<{
    publicKey: Bytes
    deriveCipher(peer: Bytes, salt: Bytes, info: string): Promise<SessionCipher>
  }>
}
