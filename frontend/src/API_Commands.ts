import { type AuthInfo, castToResponseCode, type PictureResponse, ResponseCode } from '@/types'
import { useAuthStore } from '@/stores/auth'

export const handleSave = async (matrix: string[][], pictureName: string): Promise<ResponseCode> => {
  const authStore = useAuthStore()
  try {
    const response = await fetch('http://localhost:3000/pictures/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + authStore.getToken()
      },
      body: JSON.stringify({
        name: pictureName,
        picture_data: matrix
      })
    })

    if (!response.ok) {
      const errorResponse = await response.json()
      if (errorResponse?.failed) {
        return castToResponseCode(errorResponse.code)
      } else {
        return ResponseCode.INTERNAL_ERROR
      }
    }

    const data = await response.json()
    return ResponseCode.GOOD
  } catch (error) {
    console.error(error)
    return ResponseCode.INTERNAL_ERROR
  }
}

export const handleLogin = async (username: string, password: string): Promise<ResponseCode> => {
  const authStore = useAuthStore()

  try {
    const response = await fetch('http://localhost:3000/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        username: username,
        password: password
      })
    })

    if (!response.ok) {
      console.log(response)
      const errorResponse = await response.json()
      if (errorResponse?.failed) {
        return castToResponseCode(errorResponse.code)
      } else {
        return ResponseCode.INTERNAL_ERROR
      }
    }

    const data = await response.json()
    const newAuthInfo = {
      token: data.token,
      username: data.username,
      user_id: data.user_id
    } as AuthInfo

    authStore.login(newAuthInfo)
    return ResponseCode.GOOD
  } catch (error) {
    console.log(error)
    return ResponseCode.INTERNAL_ERROR
  }
}

export const handleRegister = async (username: string, password: string): Promise<ResponseCode> => {
  try {
    const response = await fetch('http://localhost:3000/auth/register', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        username: username,
        password: password
      })
    })

    if (!response.ok) {
      const errorResponse = await response.json()
      if (errorResponse?.failed) {
        return castToResponseCode(errorResponse.code)
      } else {
        return ResponseCode.INTERNAL_ERROR
      }
    }
    return ResponseCode.GOOD
  } catch (error) {
    console.log(error)
    return ResponseCode.INTERNAL_ERROR
  }
}

export const handleGallery = async (numImages: number, pageNum: number, user_id?: string): Promise<PictureResponse> => {
  try {
    const queryParams = new URLSearchParams({})

    if (!!user_id) {
      queryParams.append('author', user_id)
    }

    queryParams.append('page', pageNum.toString())
    queryParams.append('limit', numImages.toString())

    const response = await fetch('http://localhost:3000/pictures/?' + queryParams.toString(), {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json'
      }
    })

    if (!response.ok) {
      alert('error')
      return { picture: [], total: 0 } as PictureResponse
    }

    const data = await response.json()
    return { picture: data.pictures, total: data.total } as PictureResponse
  } catch (error) {
    console.error('Greška prilikom dobijanja slika:', error)
    return { picture: [], total: 0 } as PictureResponse
  }
}

export const handlePatch = async (matrix: string[][], pictureName: string, id: string): Promise<ResponseCode> => {
  const authStore = useAuthStore()
  try {
    const response = await fetch('http://localhost:3000/pictures/' + id, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + authStore.getToken()
      },
      body: JSON.stringify({
        name: pictureName,
        picture_data: matrix
      })
    })

    if (!response.ok) {
      const errorResponse = await response.json()
      if (errorResponse?.failed) {
        return castToResponseCode(errorResponse.code)
      } else {
        return ResponseCode.INTERNAL_ERROR
      }
    }

    const data = await response.json()
    return ResponseCode.GOOD
  } catch (error) {
    console.error(error)
    return ResponseCode.INTERNAL_ERROR
  }
}

export const handleDelete = async (id: string): Promise<ResponseCode> => {
  const authStore = useAuthStore()
  try {
    const response = await fetch('http://localhost:3000/pictures/' + id, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + authStore.getToken()
      }
    })

    if (!response.ok) {
      const errorResponse = await response.json()
      if (errorResponse?.failed) {
        return castToResponseCode(errorResponse.code)
      } else {
        return ResponseCode.INTERNAL_ERROR
      }
    }

    const data = await response.json()
    return ResponseCode.GOOD
  } catch (error) {
    console.error(error)
    return ResponseCode.INTERNAL_ERROR
  }
}

export class WebSocketService {
  private ws: WebSocket | null = null
  private url: string
  private picture_id: string
  private token: string | undefined
  private onmessage: (message: string) => void

  constructor(url: string, picture_id: string, token: string | undefined, onmessage: (message: string) => void) {
    this.url = url
    this.picture_id = picture_id
    this.token = token
    this.onmessage = onmessage
  }

  connect() {
    if (this.token === undefined)
      return

    const queryParams = new URLSearchParams({})

    queryParams.append('authorization', this.token)
    queryParams.append('picture_id', this.picture_id)

    this.ws = new WebSocket(this.url + '?' + queryParams.toString())

    this.ws.onopen = () => {
      console.log('WebSocket connected')
    }

    this.ws.onmessage = (event) => {
      this.onmessage(event.data)
    }

    this.ws.onclose = () => {
      console.log('WebSocket disconnected')
    }

    this.ws.onerror = (error) => {
      console.log('WebSocket error:', error)
    }
  }

  sendMessage(message: object) {
    if (this.token === undefined)
      return

    this.ws!.send(JSON.stringify(message))
  }

  disconnect() {
    if (this.ws) {
      this.ws.close()
    }
  }
}
