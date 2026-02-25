import React, { useRef, useEffect, useState, useCallback } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import {
  checkObjectCollisions,
  checkBoxCollision,
  findFreePosition,
  findStackPosition,
  getWorldBoundingBox,
  findObjectBelow,
  findObjectToStackOn,
  findNearestObjectBelow,
  canStackOn
} from '../utils/collisionDetection'
import { FLOOR_LEVEL, OBJECT_SIZE, DEFAULT_FLOOR_SIZE, DEFAULT_FLOOR_COLOR, SCENE_BACKGROUND_COLOR } from '../constants/sceneConstants'
import { OBJECT_TYPES } from '../constants/objectTypes'
import { FLOOR_COLORS } from '../constants/floorColors'
import { AVAILABLE_MODELS } from '../constants/availableModels'
import { OBJECT_PRICES } from '../constants/objectPrices'
import './Scene3D.css'

// Импорт логотипа
import logo from '../assets/logo.jpeg'

function Scene3D() {
  const mountRef = useRef(null)
  const sceneRef = useRef(null)
  const rendererRef = useRef(null)
  const cameraRef = useRef(null)
  const perspCameraRef = useRef(null) // Сохраняем ссылку на перспективную камеру
  const orthoCameraRef = useRef(null) // Сохраняем ссылку на ортографическую камеру
  const controlsRef = useRef(null)
  const raycasterRef = useRef(null)
  const mouseRef = useRef(new THREE.Vector2())
  
  const [objects, setObjects] = useState([])
  const [is2DMode, setIs2DMode] = useState(false)
  const [isDragging, setIsDragging] = useState(false)
  const [draggedObject, setDraggedObject] = useState(null)
  const [dragPlane, setDragPlane] = useState(null)
  const [intersectionPoint, setIntersectionPoint] = useState(new THREE.Vector3())
  const [dragOffset, setDragOffset] = useState(new THREE.Vector3())
  const [selectedObjectType, setSelectedObjectType] = useState('box')
  const [selectedModel, setSelectedModel] = useState(null)
  const [activeTab, setActiveTab] = useState('primitives') // 'primitives' или 'models'
  const [isMenuOpen, setIsMenuOpen] = useState(true)
  const [floorColor, setFloorColor] = useState(DEFAULT_FLOOR_COLOR)
  const [isLoadingModel, setIsLoadingModel] = useState(false)
  const [showOrderModal, setShowOrderModal] = useState(false)
  const [isInfoPanelCollapsed, setIsInfoPanelCollapsed] = useState(true) // По умолчанию свернута
  const [floorSize, setFloorSize] = useState(DEFAULT_FLOOR_SIZE) // Размер поля по умолчанию
  const [showFloorAlert, setShowFloorAlert] = useState(false)
  const [floorAlertMessage, setFloorAlertMessage] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [phoneError, setPhoneError] = useState('')
  const overlapHelpersRef = useRef([])
  const floorMaterialRef = useRef(null)
  const floorRef = useRef(null)
  const gridHelperRef = useRef(null)
  const floorBorderRef = useRef(null)
  const gltfLoaderRef = useRef(null)
  
  // Инициализация сцены
  useEffect(() => {
    if (!mountRef.current) return

    // Создание сцены
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(SCENE_BACKGROUND_COLOR)
    sceneRef.current = scene

    // Перспективная камера (для 3D режима)
    const perspCamera = new THREE.PerspectiveCamera(
      75,
      window.innerWidth / window.innerHeight,
      0.1,
      1000
    )
    perspCamera.position.set(10, 10, 10)
    perspCamera.lookAt(0, 0, 0)
    perspCameraRef.current = perspCamera
    cameraRef.current = perspCamera // Устанавливаем как текущую камеру
    
    // Ортографическая камера (для 2D режима) - создаем заранее
    const aspect = window.innerWidth / window.innerHeight
    const orthoCamera = new THREE.OrthographicCamera(
      -15 * aspect, 15 * aspect, 15, -15, 0.1, 1000
    )
    orthoCamera.position.set(0, 50, 0)
    orthoCamera.lookAt(0, 0, 0)
    orthoCamera.up.set(0, 0, -1)
    orthoCameraRef.current = orthoCamera

    // Создание рендерера
    const renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setSize(window.innerWidth, window.innerHeight)
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    mountRef.current.appendChild(renderer.domElement)
    rendererRef.current = renderer

    // Raycaster для взаимодействий
    const raycaster = new THREE.Raycaster()
    raycasterRef.current = raycaster

    // GLTF Loader для загрузки 3D моделей
    const gltfLoader = new GLTFLoader()
    gltfLoaderRef.current = gltfLoader

    // OrbitControls для вращения сцены (привязываем к перспективной камере)
    const controls = new OrbitControls(perspCamera, renderer.domElement)
    controls.enableDamping = true // Плавное вращение
    controls.dampingFactor = 0.05
    controls.enableZoom = true
    controls.enablePan = true
    controls.minDistance = 5
    controls.maxDistance = 50
    controls.target.set(0, 0, 0)
    // Контролы работают только с правой кнопкой мыши или с зажатым Alt
    controls.mouseButtons = {
      LEFT: null, // Левая кнопка для перетаскивания объектов
      MIDDLE: THREE.MOUSE.DOLLY, // Средняя кнопка для масштабирования
      RIGHT: THREE.MOUSE.ROTATE // Правая кнопка для вращения
    }
    controls.update()
    controlsRef.current = controls

    // Освещение
    // Ambient light для общего освещения
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.5)
    scene.add(ambientLight)

    // Hemisphere light для более естественного освещения (небо/земля)
    const hemisphereLight = new THREE.HemisphereLight(0xffffff, 0x444444, 0.6)
    hemisphereLight.position.set(0, 20, 0)
    scene.add(hemisphereLight)

    // Основное направленное освещение (солнце)
    const directionalLight = new THREE.DirectionalLight(0xffffff, 1.0)
    directionalLight.position.set(15, 25, 15)
    directionalLight.castShadow = true
    directionalLight.shadow.camera.left = -30
    directionalLight.shadow.camera.right = 30
    directionalLight.shadow.camera.top = 30
    directionalLight.shadow.camera.bottom = -30
    directionalLight.shadow.camera.near = 0.1
    directionalLight.shadow.camera.far = 100
    directionalLight.shadow.mapSize.width = 2048
    directionalLight.shadow.mapSize.height = 2048
    directionalLight.shadow.bias = -0.0001
    directionalLight.shadow.normalBias = 0.02
    scene.add(directionalLight)

    // Дополнительное освещение с другой стороны для лучшей видимости деталей
    const fillLight = new THREE.DirectionalLight(0xffffff, 0.3)
    fillLight.position.set(-10, 15, -10)
    scene.add(fillLight)

    // Создание пола с сеткой
    const floorGeometry = new THREE.PlaneGeometry(floorSize, floorSize)
    const floorMaterial = new THREE.MeshStandardMaterial({
      color: new THREE.Color(floorColor),
      roughness: 0.8,
      metalness: 0.2
    })
    const floor = new THREE.Mesh(floorGeometry, floorMaterial)
    floor.rotation.x = -Math.PI / 2
    floor.position.y = FLOOR_LEVEL
    floor.receiveShadow = true
    scene.add(floor)
    floorRef.current = floor
    floorMaterialRef.current = floorMaterial

    // Сетка для визуальных ориентиров
    const gridHelper = new THREE.GridHelper(floorSize, Math.max(10, Math.floor(floorSize / 5)), 0x888888, 0x444444)
    gridHelper.position.y = FLOOR_LEVEL + 0.01
    scene.add(gridHelper)
    gridHelperRef.current = gridHelper

    // Границы поля для 2D режима
    const borderGeometry = new THREE.RingGeometry(floorSize / 2 - 0.1, floorSize / 2, 64)
    const borderMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide
    })
    const floorBorder = new THREE.Mesh(borderGeometry, borderMaterial)
    floorBorder.rotation.x = -Math.PI / 2
    floorBorder.position.y = FLOOR_LEVEL + 0.02
    floorBorder.visible = false
    scene.add(floorBorder)
    floorBorderRef.current = floorBorder

    // Оси координат
    const axesHelper = new THREE.AxesHelper(5)
    scene.add(axesHelper)

    // Обработка изменения размера окна
    const handleResize = () => {
      if (!rendererRef.current) return
      
      if (is2DMode && orthoCameraRef.current) {
        const aspect = window.innerWidth / window.innerHeight
        orthoCameraRef.current.left = -15 * aspect
        orthoCameraRef.current.right = 15 * aspect
        orthoCameraRef.current.top = 15
        orthoCameraRef.current.bottom = -15
        orthoCameraRef.current.updateProjectionMatrix()
      } else if (perspCameraRef.current) {
        perspCameraRef.current.aspect = window.innerWidth / window.innerHeight
        perspCameraRef.current.updateProjectionMatrix()
      }
      
      rendererRef.current.setSize(window.innerWidth, window.innerHeight)
    }

    window.addEventListener('resize', handleResize)

    // Анимационный цикл
    const animate = () => {
      requestAnimationFrame(animate)
      if (controlsRef.current) {
        controlsRef.current.update()
      }
      if (rendererRef.current && sceneRef.current && cameraRef.current) {
        rendererRef.current.render(sceneRef.current, cameraRef.current)
      }
    }
    animate()

    return () => {
      window.removeEventListener('resize', handleResize)
      if (controlsRef.current) {
        controlsRef.current.dispose()
      }
      if (mountRef.current && rendererRef.current) {
        mountRef.current.removeChild(rendererRef.current.domElement)
      }
      rendererRef.current?.dispose()
    }
  }, [])

  // Создание визуализации пересечений для 2D режима
  const updateOverlapVisualization = useCallback(() => {
    if (!sceneRef.current) return

    // Удаляем старые индикаторы
    overlapHelpersRef.current.forEach(helper => {
      if (helper.parent) {
        sceneRef.current.remove(helper)
      }
    })
    overlapHelpersRef.current = []

    if (!is2DMode) return

    // Создаем индикаторы для всех объектов в 2D режиме
    objects.forEach((obj, index) => {
      const box = getWorldBoundingBox(obj.mesh)
      
      // Получаем цвет материала объекта
      let objectColor = 0x888888 // Цвет по умолчанию
      if (obj.mesh.isMesh && obj.mesh.material) {
        // Для обычных мешей
        const material = Array.isArray(obj.mesh.material) 
          ? obj.mesh.material[0] 
          : obj.mesh.material
        if (material && material.color) {
          objectColor = material.color
        }
      } else if (obj.mesh.isGroup) {
        // Для Group (3D моделей) ищем первый mesh с материалом
        obj.mesh.traverse((child) => {
          if (child.isMesh && child.material && objectColor === 0x888888) {
            const material = Array.isArray(child.material) 
              ? child.material[0] 
              : child.material
            if (material && material.color) {
              objectColor = material.color
            }
          }
        })
      }
      
      // Создаем плоский прямоугольник для отображения в 2D
      const planeGeometry = new THREE.PlaneGeometry(
        box.max.x - box.min.x,
        box.max.z - box.min.z
      )
      const planeMaterial = new THREE.MeshBasicMaterial({
        color: objectColor,
        transparent: true,
        opacity: 0.3,
        side: THREE.DoubleSide
      })
      const plane = new THREE.Mesh(planeGeometry, planeMaterial)
      plane.rotation.x = -Math.PI / 2
      plane.position.set(
        (box.max.x + box.min.x) / 2,
        FLOOR_LEVEL + 0.02,
        (box.max.z + box.min.z) / 2
      )
      sceneRef.current.add(plane)
      overlapHelpersRef.current.push(plane)

      // Добавляем контур для лучшей видимости
      const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(
        box.max.x - box.min.x,
        0.01,
        box.max.z - box.min.z
      ))
      const lineMaterial = new THREE.LineBasicMaterial({
        color: objectColor,
        linewidth: 2
      })
      const wireframe = new THREE.LineSegments(edges, lineMaterial)
      wireframe.position.set(
        (box.max.x + box.min.x) / 2,
        FLOOR_LEVEL + 0.03,
        (box.max.z + box.min.z) / 2
      )
      sceneRef.current.add(wireframe)
      overlapHelpersRef.current.push(wireframe)

      // Проверяем пересечения с другими объектами
      objects.forEach((otherObj, otherIndex) => {
        if (index >= otherIndex) return

        const otherBox = getWorldBoundingBox(otherObj.mesh)
        
        // Проверяем пересечение по X и Z (горизонтальная проекция)
        const xOverlap = box.min.x < otherBox.max.x && box.max.x > otherBox.min.x
        const zOverlap = box.min.z < otherBox.max.z && box.max.z > otherBox.min.z

        if (xOverlap && zOverlap) {
          // Создаем индикатор пересечения
          const overlapMinX = Math.max(box.min.x, otherBox.min.x)
          const overlapMaxX = Math.min(box.max.x, otherBox.max.x)
          const overlapMinZ = Math.max(box.min.z, otherBox.min.z)
          const overlapMaxZ = Math.min(box.max.z, otherBox.max.z)

          const overlapGeometry = new THREE.PlaneGeometry(
            overlapMaxX - overlapMinX,
            overlapMaxZ - overlapMinZ
          )
          const overlapMaterial = new THREE.MeshBasicMaterial({
            color: 0xff0000,
            transparent: true,
            opacity: 0.5,
            side: THREE.DoubleSide
          })
          const overlapPlane = new THREE.Mesh(overlapGeometry, overlapMaterial)
          overlapPlane.rotation.x = -Math.PI / 2
          overlapPlane.position.set(
            (overlapMinX + overlapMaxX) / 2,
            FLOOR_LEVEL + 0.05,
            (overlapMinZ + overlapMaxZ) / 2
          )
          sceneRef.current.add(overlapPlane)
          overlapHelpersRef.current.push(overlapPlane)
        }
      })
    })
  }, [objects, is2DMode])

  // Переключение между 2D и 3D режимами
  const toggle2DMode = useCallback(() => {
    if (!cameraRef.current || !controlsRef.current || !perspCameraRef.current || !orthoCameraRef.current) return

    setIs2DMode(prev => {
      const newMode = !prev
      
      if (newMode) {
        // Переключение в ортографический режим (вид сверху)
        // Обновляем параметры ортографической камеры при необходимости
        const aspect = window.innerWidth / window.innerHeight
        orthoCameraRef.current.left = -15 * aspect
        orthoCameraRef.current.right = 15 * aspect
        orthoCameraRef.current.top = 15
        orthoCameraRef.current.bottom = -15
        orthoCameraRef.current.updateProjectionMatrix()
        
        // Переключаемся на ортографическую камеру
        cameraRef.current = orthoCameraRef.current
        
        // Отключаем контролы в 2D режиме
        controlsRef.current.enabled = false
      } else {
        // Переключение обратно в перспективный режим
        // Переключаемся на перспективную камеру
        cameraRef.current = perspCameraRef.current
        
        // Убеждаемся, что OrbitControls привязан к правильной камере
        if (controlsRef.current.object !== perspCameraRef.current) {
          controlsRef.current.object = perspCameraRef.current
        }
        
        // Включаем контролы в 3D режиме
        controlsRef.current.enabled = true
        controlsRef.current.target.set(0, 0, 0)
        
        // Обновляем контролы
        controlsRef.current.update()
        
        // Принудительно обновляем контролы в следующем кадре для надежности
        requestAnimationFrame(() => {
          if (controlsRef.current && perspCameraRef.current) {
            controlsRef.current.update()
          }
        })
      }
      
      // Обновляем видимость границ поля
      if (floorBorderRef.current) {
        floorBorderRef.current.visible = newMode
      }
      
      return newMode
    })
  }, [])

  // Обновление размера поля
  const updateFloorGeometry = useCallback(() => {
    if (!sceneRef.current || !floorRef.current || !gridHelperRef.current) return

    // Обновляем размер пола
    const newFloorGeometry = new THREE.PlaneGeometry(floorSize, floorSize)
    floorRef.current.geometry.dispose()
    floorRef.current.geometry = newFloorGeometry

    // Обновляем сетку
    sceneRef.current.remove(gridHelperRef.current)
    const newGridHelper = new THREE.GridHelper(floorSize, Math.max(10, Math.floor(floorSize / 5)), 0x888888, 0x444444)
    newGridHelper.position.y = FLOOR_LEVEL + 0.01
    sceneRef.current.add(newGridHelper)
    gridHelperRef.current = newGridHelper

    // Обновляем границы поля
    if (floorBorderRef.current) {
      sceneRef.current.remove(floorBorderRef.current)
      const newBorderGeometry = new THREE.RingGeometry(floorSize / 2 - 0.1, floorSize / 2, 64)
      const borderMaterial = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        side: THREE.DoubleSide
      })
      const newFloorBorder = new THREE.Mesh(newBorderGeometry, borderMaterial)
      newFloorBorder.rotation.x = -Math.PI / 2
      newFloorBorder.position.y = FLOOR_LEVEL + 0.02
      newFloorBorder.visible = is2DMode
      sceneRef.current.add(newFloorBorder)
      floorBorderRef.current = newFloorBorder
    }

    // Обновляем камеру в 2D режиме
    if (is2DMode && orthoCameraRef.current) {
      const aspect = window.innerWidth / window.innerHeight
      const viewSize = Math.max(floorSize / 2, 15)
      orthoCameraRef.current.left = -viewSize * aspect
      orthoCameraRef.current.right = viewSize * aspect
      orthoCameraRef.current.top = viewSize
      orthoCameraRef.current.bottom = -viewSize
      orthoCameraRef.current.updateProjectionMatrix()
    }
  }, [floorSize, is2DMode])

  // Обработчик изменения размера поля
  const handleFloorSizeChange = useCallback((event) => {
    const newSize = parseFloat(event.target.value)
    setFloorSize(newSize)
  }, [])

  // Обновление геометрии поля при изменении размера
  useEffect(() => {
    updateFloorGeometry()
  }, [updateFloorGeometry])

  // Проверка, находится ли объект в пределах поля
  const isObjectWithinFloorBounds = useCallback((mesh, position) => {
    const halfSize = floorSize / 2
    const margin = 0.1 // Небольшой отступ от края
    
    // Временно устанавливаем позицию для вычисления bounding box
    const originalPosition = mesh.position.clone()
    mesh.position.copy(position)
    
    // Получаем bounding box объекта в мировых координатах
    const box = new THREE.Box3().setFromObject(mesh)
    
    // Восстанавливаем оригинальную позицию
    mesh.position.copy(originalPosition)
    
    // Используем реальные границы bounding box (min/max), а не вычисляем от центра
    // Это важно для Group объектов, где центр может не совпадать с геометрическим центром
    // Но нужно пересчитать границы для новой позиции
    const boxCenter = box.getCenter(new THREE.Vector3())
    const centerOffsetX = boxCenter.x - originalPosition.x
    const centerOffsetZ = boxCenter.z - originalPosition.z
    
    // Вычисляем границы при новой позиции
    const minX = position.x + (box.min.x - boxCenter.x)
    const maxX = position.x + (box.max.x - boxCenter.x)
    const minZ = position.z + (box.min.z - boxCenter.z)
    const maxZ = position.z + (box.max.z - boxCenter.z)
    
    return (
      minX >= -halfSize + margin &&
      maxX <= halfSize - margin &&
      minZ >= -halfSize + margin &&
      maxZ <= halfSize - margin
    )
  }, [floorSize])

  // Ограничение позиции объекта в пределах поля
  const constrainPositionToFloorBounds = useCallback((mesh, position) => {
    const halfSize = floorSize / 2
    const margin = 0.1
    
    // Получаем bounding box при текущей позиции для вычисления смещения
    // Смещение центра bounding box от позиции объекта постоянно для данного объекта
    const originalPosition = mesh.position.clone()
    const originalBox = new THREE.Box3().setFromObject(mesh)
    const originalBoxCenter = originalBox.getCenter(new THREE.Vector3())
    
    // Вычисляем смещение центра bounding box от позиции объекта
    // Это смещение не зависит от позиции объекта
    const centerOffsetX = originalBoxCenter.x - originalPosition.x
    const centerOffsetZ = originalBoxCenter.z - originalPosition.z
    
    // Вычисляем размеры объекта (они не зависят от позиции)
    const size = originalBox.getSize(new THREE.Vector3())
    
    // Вычисляем реальные границы объекта при новой позиции
    // Используем смещение центра для правильного вычисления границ
    const minX = position.x + centerOffsetX - size.x / 2
    const maxX = position.x + centerOffsetX + size.x / 2
    const minZ = position.z + centerOffsetZ - size.z / 2
    const maxZ = position.z + centerOffsetZ + size.z / 2
    
    // Вычисляем ограничения для позиции объекта
    const constrainedPosition = position.clone()
    
    // Если объект выходит за левую границу
    if (minX < -halfSize + margin) {
      // Корректируем позицию так, чтобы minX был на границе
      constrainedPosition.x = -halfSize + margin - centerOffsetX + size.x / 2
    }
    // Если объект выходит за правую границу
    if (maxX > halfSize - margin) {
      // Корректируем позицию так, чтобы maxX был на границе
      constrainedPosition.x = halfSize - margin - centerOffsetX - size.x / 2
    }
    // Если объект выходит за переднюю границу (отрицательный Z)
    if (minZ < -halfSize + margin) {
      // Корректируем позицию так, чтобы minZ был на границе
      constrainedPosition.z = -halfSize + margin - centerOffsetZ + size.z / 2
    }
    // Если объект выходит за заднюю границу (положительный Z)
    if (maxZ > halfSize - margin) {
      // Корректируем позицию так, чтобы maxZ был на границе
      constrainedPosition.z = halfSize - margin - centerOffsetZ - size.z / 2
    }
    
    return constrainedPosition
  }, [floorSize])

  // Показ alert о нехватке места
  const showFloorSpaceAlert = useCallback((objectName) => {
    const message = `Место на поле закончилось!\n\nОбъект "${objectName}" не помещается на текущем поле.\n\nПожалуйста, увеличьте размер поля с помощью бегунка в правом нижнем углу.`
    setFloorAlertMessage(message)
    setShowFloorAlert(true)
  }, [])

  // Обновление визуализации при изменении объектов или режима
  useEffect(() => {
    updateOverlapVisualization()
  }, [updateOverlapVisualization])

  // Создание геометрии в зависимости от типа объекта
  const createGeometry = useCallback((type) => {
    switch (type) {
      case 'box':
        return new THREE.BoxGeometry(OBJECT_SIZE, OBJECT_SIZE, OBJECT_SIZE)
      case 'sphere':
        return new THREE.SphereGeometry(OBJECT_SIZE / 2, 32, 32)
      case 'cylinder':
        return new THREE.CylinderGeometry(OBJECT_SIZE / 2, OBJECT_SIZE / 2, OBJECT_SIZE, 32)
      case 'cone':
        return new THREE.ConeGeometry(OBJECT_SIZE / 2, OBJECT_SIZE, 32)
      case 'torus':
        return new THREE.TorusGeometry(OBJECT_SIZE / 2, OBJECT_SIZE / 4, 16, 100)
      case 'octahedron':
        return new THREE.OctahedronGeometry(OBJECT_SIZE / 2)
      case 'tetrahedron':
        return new THREE.TetrahedronGeometry(OBJECT_SIZE / 2)
      case 'dodecahedron':
        return new THREE.DodecahedronGeometry(OBJECT_SIZE / 2)
      case 'icosahedron':
        return new THREE.IcosahedronGeometry(OBJECT_SIZE / 2)
      default:
        return new THREE.BoxGeometry(OBJECT_SIZE, OBJECT_SIZE, OBJECT_SIZE)
    }
  }, [])

  // Добавление нового объекта (примитив)
  const addObject = useCallback(() => {
    if (!sceneRef.current) return

    const geometry = createGeometry(selectedObjectType)
    const material = new THREE.MeshStandardMaterial({
      color: new THREE.Color().setHSL(Math.random(), 0.7, 0.6),
      roughness: 0.5,
      metalness: 0.3
    })
    const mesh = new THREE.Mesh(geometry, material)
    mesh.castShadow = true
    mesh.receiveShadow = true

    // Находим свободную позицию
    const position = findFreePosition(objects, FLOOR_LEVEL, OBJECT_SIZE, floorSize)
    
    // Если не найдено свободное место
    if (!position) {
      const objectType = OBJECT_TYPES.find(t => t.id === selectedObjectType)
      const objectName = objectType?.name || selectedObjectType
      
      // Освобождаем ресурсы
      mesh.geometry.dispose()
      mesh.material.dispose()
      
      showFloorSpaceAlert(objectName)
      return
    }
    
    mesh.position.copy(position)

    // Проверяем, помещается ли объект в пределах поля
    if (!isObjectWithinFloorBounds(mesh, position)) {
      const objectType = OBJECT_TYPES.find(t => t.id === selectedObjectType)
      const objectName = objectType?.name || selectedObjectType
      const objectId = Date.now()
      
      showFloorSpaceAlert(objectName)
      return
    }

    sceneRef.current.add(mesh)

    const newObject = {
      id: Date.now(),
      mesh,
      type: selectedObjectType
    }

    setObjects(prev => [...prev, newObject])
  }, [objects, selectedObjectType, createGeometry, floorSize, isObjectWithinFloorBounds, showFloorSpaceAlert])

  // Удаление объекта
  const removeObject = useCallback((objectId) => {
    if (!sceneRef.current) return

    setObjects(prev => {
      const objectToRemove = prev.find(obj => obj.id === objectId)
      if (objectToRemove) {
        // Удаляем объект из сцены
        sceneRef.current.remove(objectToRemove.mesh)
        
        // Очищаем геометрию и материалы для освобождения памяти
        if (objectToRemove.mesh.isMesh) {
          objectToRemove.mesh.geometry?.dispose()
          if (objectToRemove.mesh.material) {
            const materials = Array.isArray(objectToRemove.mesh.material) 
              ? objectToRemove.mesh.material 
              : [objectToRemove.mesh.material]
            materials.forEach(mat => mat.dispose())
          }
        } else if (objectToRemove.mesh.isGroup) {
          // Для моделей (Group) очищаем все дочерние элементы
          objectToRemove.mesh.traverse((child) => {
            if (child.isMesh) {
              child.geometry?.dispose()
              if (child.material) {
                const materials = Array.isArray(child.material) 
                  ? child.material 
                  : [child.material]
                materials.forEach(mat => mat.dispose())
              }
            }
          })
        }
        
        return prev.filter(obj => obj.id !== objectId)
      }
      return prev
    })
  }, [])

  // Удаление всех объектов
  const removeAllObjects = useCallback(() => {
    if (!sceneRef.current || objects.length === 0) return

    // Удаляем все объекты из сцены и освобождаем ресурсы
    objects.forEach(obj => {
      sceneRef.current.remove(obj.mesh)
      
      // Очищаем геометрию и материалы для освобождения памяти
      if (obj.mesh.isMesh) {
        obj.mesh.geometry?.dispose()
        if (obj.mesh.material) {
          const materials = Array.isArray(obj.mesh.material) 
            ? obj.mesh.material 
            : [obj.mesh.material]
          materials.forEach(mat => mat.dispose())
        }
      } else if (obj.mesh.isGroup) {
        // Для моделей (Group) очищаем все дочерние элементы
        obj.mesh.traverse((child) => {
          if (child.isMesh) {
            child.geometry?.dispose()
            if (child.material) {
              const materials = Array.isArray(child.material) 
                ? child.material 
                : [child.material]
              materials.forEach(mat => mat.dispose())
            }
          }
        })
      }
    })
    
    setObjects([])
  }, [objects])

  // Добавление 3D модели
  const addModel = useCallback(() => {
    if (!sceneRef.current || !selectedModel) {
      console.error('Cannot add model: scene or model not available', { scene: !!sceneRef.current, model: !!selectedModel })
      return
    }

    if (!gltfLoaderRef.current) {
      // Создаем loader, если его еще нет
      gltfLoaderRef.current = new GLTFLoader()
    }

    setIsLoadingModel(true)
    console.log('Loading model:', selectedModel.path)

    gltfLoaderRef.current.load(
      selectedModel.path,
      (gltf) => {
        console.log('Model loaded successfully:', gltf)
        const model = gltf.scene.clone()
        
        // Включаем тени и улучшаем материалы для всех мешей в модели
        model.traverse((child) => {
          if (child.isMesh) {
            child.castShadow = true
            child.receiveShadow = true
            
            // Улучшаем материалы для лучшего отображения
            if (child.material) {
              // Если материал массив, обрабатываем каждый
              const materials = Array.isArray(child.material) ? child.material : [child.material]
              materials.forEach(mat => {
                if (mat.isMeshStandardMaterial || mat.isMeshPhysicalMaterial) {
                  // Улучшаем настройки материала для лучшего освещения
                  mat.needsUpdate = true
                }
              })
            }
          }
        })

        // Вычисляем размер модели для правильного размещения
        const box = new THREE.Box3().setFromObject(model)
        const size = box.getSize(new THREE.Vector3())
        const maxSize = Math.max(size.x, size.z)
        
        console.log('Model size:', size, 'maxSize:', maxSize)
        
        // Масштабируем модель, если она слишком большая (максимум 5 единиц)
        const scale = maxSize > 5 ? 5 / maxSize : 1
        if (scale !== 1) {
          model.scale.multiplyScalar(scale)
          // Пересчитываем box после масштабирования
          box.setFromObject(model)
        }

        // Находим свободную позицию
        // Используем реальный размер модели для поиска позиции
        const scaledSize = maxSize * scale
        const modelSize = Math.max(scaledSize, OBJECT_SIZE)
        
        // Вычисляем смещение от центра до нижней грани (это константа для модели)
        const centerToBottom = box.min.y - box.getCenter(new THREE.Vector3()).y
        
        // Сначала пробуем центр
        const centerX = 0
        const centerZ = 0
        const centerY = FLOOR_LEVEL - centerToBottom
        let freePosition = null
        
        // Временно устанавливаем модель в центр для проверки
        model.position.set(centerX, centerY, centerZ)
        const centerBox = new THREE.Box3().setFromObject(model)
        
        // Проверяем коллизии в центре
        let hasCollision = false
        for (const obj of objects) {
          const objBox = getWorldBoundingBox(obj.mesh)
          if (checkBoxCollision(centerBox, objBox)) {
            hasCollision = true
            break
          }
        }
        
        if (!hasCollision && isObjectWithinFloorBounds(model, model.position)) {
          // Центр свободен - используем его
          freePosition = new THREE.Vector3(centerX, centerY, centerZ)
        } else {
          // Центр занят - ищем ближайшее свободное место
          // Сбрасываем позицию модели перед поиском
          model.position.set(0, FLOOR_LEVEL, 0)
          const foundPosition = findFreePosition(objects, FLOOR_LEVEL, modelSize, floorSize)
          if (foundPosition) {
            // Устанавливаем Y позицию для найденной позиции
            freePosition = new THREE.Vector3(foundPosition.x, centerY, foundPosition.z)
          }
        }
        
        // Если не найдено свободное место
        if (!freePosition) {
          setIsLoadingModel(false)
          
          // Освобождаем ресурсы модели
          model.traverse((child) => {
            if (child.isMesh) {
              child.geometry?.dispose()
              if (child.material) {
                const materials = Array.isArray(child.material) 
                  ? child.material 
                  : [child.material]
                materials.forEach(mat => mat.dispose())
              }
            }
          })
          
          showFloorSpaceAlert(selectedModel.name)
          return
        }
        
        // Устанавливаем финальную позицию модели
        model.position.copy(freePosition)
        
        console.log('Model position:', model.position, 'scale:', scale)

        // Проверяем, помещается ли модель в пределах поля
        if (!isObjectWithinFloorBounds(model, model.position)) {
          setIsLoadingModel(false)
          
          // Освобождаем ресурсы модели
          model.traverse((child) => {
            if (child.isMesh) {
              child.geometry?.dispose()
              if (child.material) {
                const materials = Array.isArray(child.material) 
                  ? child.material 
                  : [child.material]
                materials.forEach(mat => mat.dispose())
              }
            }
          })
          
          showFloorSpaceAlert(selectedModel.name)
          return
        }

        sceneRef.current.add(model)

        const newObject = {
          id: Date.now(),
          mesh: model,
          type: 'model',
          modelName: selectedModel.name
        }

    setObjects(prev => [...prev, newObject])
    setIsLoadingModel(false)
    console.log('Model added to scene:', newObject)
      },
      (progress) => {
        // Прогресс загрузки можно отслеживать здесь
        if (progress.lengthComputable) {
          console.log('Loading progress:', (progress.loaded / progress.total * 100) + '%')
        }
      },
      (error) => {
        console.error('Error loading model:', error)
        setIsLoadingModel(false)
        alert('Ошибка загрузки модели: ' + error.message)
      }
    )
  }, [objects, selectedModel, floorSize, isObjectWithinFloorBounds, showFloorSpaceAlert])

  // Обработка начала перетаскивания
  const handleMouseDown = useCallback((event) => {
    // Обрабатываем только левую кнопку мыши для перетаскивания объектов
    if (event.button !== 0) return
    
    if (!raycasterRef.current || !cameraRef.current || !sceneRef.current) return

    mouseRef.current.x = (event.clientX / window.innerWidth) * 2 - 1
    mouseRef.current.y = -(event.clientY / window.innerHeight) * 2 + 1

    raycasterRef.current.setFromCamera(mouseRef.current, cameraRef.current)
    // Собираем все меши из объектов (включая модели, которые могут быть Group)
    const meshes = []
    objects.forEach(obj => {
      if (obj.mesh.isMesh) {
        meshes.push(obj.mesh)
      } else {
        // Если это Group (модель), добавляем все меши из него
        obj.mesh.traverse((child) => {
          if (child.isMesh) {
            meshes.push(child)
          }
        })
      }
    })
    const intersects = raycasterRef.current.intersectObjects(meshes, false)

    if (intersects.length > 0) {
      // Находим объект, которому принадлежит пересеченный меш
      const intersectedMesh = intersects[0].object
      const intersectedObject = objects.find(obj => {
        if (obj.mesh === intersectedMesh) return true
        // Проверяем, если это модель (Group), ищем в её дочерних элементах
        if (obj.mesh.isGroup) {
          let found = false
          obj.mesh.traverse((child) => {
            if (child === intersectedMesh) found = true
          })
          return found
        }
        return false
      })
      if (intersectedObject) {
        setIsDragging(true)
        setDraggedObject(intersectedObject)

        // Визуальная обратная связь - делаем объект немного прозрачным
        if (intersectedObject.mesh.isMesh && intersectedObject.mesh.material) {
          intersectedObject.mesh.material.transparent = true
          intersectedObject.mesh.material.opacity = 0.7
        } else if (intersectedObject.mesh.isGroup) {
          // Для моделей (Group) делаем прозрачными все меши
          intersectedObject.mesh.traverse((child) => {
            if (child.isMesh && child.material) {
              child.material.transparent = true
              child.material.opacity = 0.7
            }
          })
        }

        // Создаем плоскость для перетаскивания на текущей высоте объекта
        // Для Group объектов используем позицию Group, а не отдельного меша
        let objectY = intersectedObject.mesh.position.y
        
        // Если это модель (Group), вычисляем правильную высоту на основе bounding box
        if (intersectedObject.mesh.isGroup) {
          const box = new THREE.Box3().setFromObject(intersectedObject.mesh)
          objectY = box.min.y + (box.max.y - box.min.y) / 2
        }
        
        const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -objectY)
        setDragPlane(plane)

        // Вычисляем начальную точку пересечения
        const point = new THREE.Vector3()
        raycasterRef.current.ray.intersectPlane(plane, point)
        setIntersectionPoint(point)
        
        // Сохраняем смещение от точки клика до центра объекта
        const offset = new THREE.Vector3()
        offset.subVectors(intersectedObject.mesh.position, point)
        setDragOffset(offset)
      }
    }
  }, [objects])

  // Обработка перемещения мыши
  const handleMouseMove = useCallback((event) => {
    if (!isDragging || !draggedObject || !raycasterRef.current || !cameraRef.current || !dragPlane) return

    mouseRef.current.x = (event.clientX / window.innerWidth) * 2 - 1
    mouseRef.current.y = -(event.clientY / window.innerHeight) * 2 + 1

    raycasterRef.current.setFromCamera(mouseRef.current, cameraRef.current)

    const point = new THREE.Vector3()
    if (raycasterRef.current.ray.intersectPlane(dragPlane, point)) {
      // Вычисляем высоту объекта
      let objectHeight = OBJECT_SIZE
      let currentY = draggedObject.mesh.position.y
      
      // Для моделей (Group) вычисляем высоту на основе bounding box
      if (draggedObject.mesh.isGroup) {
        const box = new THREE.Box3().setFromObject(draggedObject.mesh)
        objectHeight = box.max.y - box.min.y
        currentY = box.min.y + objectHeight / 2
      }
      
      // Применяем смещение для более точного позиционирования
      const newPosition = new THREE.Vector3(
        point.x + dragOffset.x,
        currentY,
        point.z + dragOffset.z
      )
      
      // Ограничиваем по оси Y (не ниже пола)
      // Для Group объектов используем правильную высоту
      if (draggedObject.mesh.isGroup) {
        const box = new THREE.Box3().setFromObject(draggedObject.mesh)
        const minY = box.min.y
        const minAllowedY = FLOOR_LEVEL
        if (minY < minAllowedY) {
          newPosition.y = minAllowedY + objectHeight / 2
        }
      } else {
        newPosition.y = Math.max(FLOOR_LEVEL + objectHeight / 2, newPosition.y)
      }

      // Сохраняем предыдущую позицию
      const previousPosition = draggedObject.mesh.position.clone()
      
      // Ограничиваем позицию в пределах поля перед проверкой коллизий
      const constrainedPosition = constrainPositionToFloorBounds(draggedObject.mesh, newPosition)
      newPosition.copy(constrainedPosition)
      
      // Для моделей (Group) сначала проверяем коллизии ДО установки позиции
      if (draggedObject.mesh.isGroup) {
        // Временно устанавливаем новую позицию для проверки коллизий
        draggedObject.mesh.position.copy(newPosition)
        
        // Обновляем bounding box после изменения позиции
        const draggedBox = getWorldBoundingBox(draggedObject.mesh)
        
        // Проверяем коллизии с другими объектами
        let hasCollision = false
        for (const obj of objects) {
          if (obj.mesh !== draggedObject.mesh) {
            const objBox = getWorldBoundingBox(obj.mesh)
            // Проверяем пересечение по всем осям
            if (checkBoxCollision(draggedBox, objBox)) {
              hasCollision = true
              break
            }
          }
        }
        
        if (hasCollision) {
          // Если есть коллизия, возвращаем предыдущую позицию
          draggedObject.mesh.position.copy(previousPosition)
          setIntersectionPoint(point)
          return
        }
        
        // Если коллизий нет, продолжаем с новой позицией
      } else {
        // Для простых объектов устанавливаем позицию
        draggedObject.mesh.position.copy(newPosition)
      }
      
      // Для моделей (Group) не проверяем стекирование - они должны оставаться на полу и не пересекаться
      let targetForStacking = null
      if (!draggedObject.mesh.isGroup) {
        // Проверяем возможность стекирования на объект под перетаскиваемым (только для простых объектов)
        const objectBelow = findObjectBelow(draggedObject.mesh, objects, FLOOR_LEVEL)
        
        // Также проверяем объекты, над которыми перетаскивается куб (для автоматического стекирования)
        const objectToStackOn = findObjectToStackOn(draggedObject.mesh, objects, newPosition.y)
        
        // Выбираем самый высокий объект для стекирования (только если это не модели)
        if (objectBelow && objectToStackOn) {
          if (!objectBelow.mesh.isGroup && !objectToStackOn.mesh.isGroup) {
            const belowBox = getWorldBoundingBox(objectBelow.mesh)
            const stackOnBox = getWorldBoundingBox(objectToStackOn.mesh)
            targetForStacking = stackOnBox.max.y > belowBox.max.y ? objectToStackOn : objectBelow
          }
        } else if (objectBelow && !objectBelow.mesh.isGroup) {
          targetForStacking = objectBelow
        } else if (objectToStackOn && !objectToStackOn.mesh.isGroup) {
          targetForStacking = objectToStackOn
        }
      }
      
      if (targetForStacking) {
        // Найден объект для стекирования - устанавливаем куб точно на его верхнюю грань
        const stackPos = findStackPosition(
          draggedObject.mesh,
          targetForStacking,
          FLOOR_LEVEL
        )
        draggedObject.mesh.position.copy(stackPos)
      } else {
        // Нет объекта для стекирования - проверяем, нужно ли опустить куб
        // Для моделей (Group) не ищем объекты для стекирования - они должны оставаться на полу
        if (!draggedObject.mesh.isGroup) {
          // Ищем ближайший объект под кубом (только для простых объектов)
          const nearestBelow = findNearestObjectBelow(draggedObject.mesh, objects, FLOOR_LEVEL)
          
          if (nearestBelow && !nearestBelow.mesh.isGroup) {
            // Найден объект под кубом - опускаем его на этот объект
            const stackPos = findStackPosition(
              draggedObject.mesh,
              nearestBelow,
              FLOOR_LEVEL
            )
            draggedObject.mesh.position.copy(stackPos)
          } else {
            // Нет объекта под кубом - опускаем на пол
            const draggedBox = getWorldBoundingBox(draggedObject.mesh)
            const minYOnFloor = FLOOR_LEVEL + objectHeight / 2
            
            if (draggedBox.min.y > minYOnFloor + 0.01) {
              draggedObject.mesh.position.y = minYOnFloor
            }
          }
        } else {
          // Для моделей просто опускаем на пол, если они выше
          const draggedBox = getWorldBoundingBox(draggedObject.mesh)
          const centerToBottom = draggedBox.min.y - draggedObject.mesh.position.y
          const minAllowedY = FLOOR_LEVEL
          
          if (draggedBox.min.y > minAllowedY + 0.01) {
            draggedObject.mesh.position.y = minAllowedY - centerToBottom
          }
        }
        
        // Проверяем коллизии после установки позиции (для простых объектов)
        if (!draggedObject.mesh.isGroup) {
          const collision = checkObjectCollisions(
            draggedObject.mesh,
            objects,
            FLOOR_LEVEL
          )

          if (collision.collision) {
            if (collision.reason === 'object' && collision.otherObject) {
              // Для простых объектов проверяем возможность стекирования
              const otherBox = getWorldBoundingBox(collision.otherObject.mesh)
              const draggedBox = getWorldBoundingBox(draggedObject.mesh)
              
              // Если объекты пересекаются по X и Z, проверяем возможность стекирования
              if (canStackOn(draggedBox, otherBox)) {
                // Устанавливаем объект точно на верхнюю грань
                const stackPos = findStackPosition(
                  draggedObject.mesh,
                  collision.otherObject,
                  FLOOR_LEVEL
                )
                draggedObject.mesh.position.copy(stackPos)
              } else {
                // Если объект находится сбоку или снизу, возвращаем предыдущую позицию
                draggedObject.mesh.position.copy(previousPosition)
              }
            } else if (collision.reason === 'floor') {
              // Если объект ниже пола, поднимаем его
              draggedObject.mesh.position.y = FLOOR_LEVEL + objectHeight / 2
            } else {
              // В других случаях возвращаем предыдущую позицию
              draggedObject.mesh.position.copy(previousPosition)
            }
          }
        } else {
          // Для моделей (Group) дополнительно проверяем коллизии после всех манипуляций
          const draggedBox = getWorldBoundingBox(draggedObject.mesh)
          
          // Проверяем коллизии напрямую через bounding boxes
          let hasCollision = false
          for (const obj of objects) {
            if (obj.mesh !== draggedObject.mesh) {
              const objBox = getWorldBoundingBox(obj.mesh)
              // Проверяем пересечение по всем осям
              if (checkBoxCollision(draggedBox, objBox)) {
                hasCollision = true
                break
              }
            }
          }
          
          if (hasCollision) {
            // Если есть коллизия с другим объектом, возвращаем предыдущую позицию
            draggedObject.mesh.position.copy(previousPosition)
          } else {
            // Проверяем уровень пола
            if (draggedBox.min.y < FLOOR_LEVEL) {
              // Если объект ниже пола, поднимаем его
              const centerToBottom = draggedBox.min.y - draggedObject.mesh.position.y
              draggedObject.mesh.position.y = FLOOR_LEVEL - centerToBottom
            }
          }
        }
      }

      setIntersectionPoint(point)
    }
  }, [isDragging, draggedObject, dragPlane, dragOffset, objects])

  // Обработка окончания перетаскивания
  const handleMouseUp = useCallback(() => {
    if (draggedObject) {
      // Возвращаем нормальную прозрачность
      if (draggedObject.mesh.isMesh && draggedObject.mesh.material) {
        draggedObject.mesh.material.opacity = 1.0
        draggedObject.mesh.material.transparent = false
      } else if (draggedObject.mesh.isGroup) {
        // Для моделей (Group) возвращаем прозрачность всем мешам
        draggedObject.mesh.traverse((child) => {
          if (child.isMesh && child.material) {
            child.material.opacity = 1.0
            child.material.transparent = false
          }
        })
      }
    }
    setIsDragging(false)
    setDraggedObject(null)
    setDragPlane(null)
    setDragOffset(new THREE.Vector3())
  }, [draggedObject])

  // Привязка обработчиков событий
  useEffect(() => {
    const canvas = rendererRef.current?.domElement
    if (!canvas) return

    canvas.addEventListener('mousedown', handleMouseDown)
    canvas.addEventListener('mousemove', handleMouseMove)
    canvas.addEventListener('mouseup', handleMouseUp)

    return () => {
      canvas.removeEventListener('mousedown', handleMouseDown)
      canvas.removeEventListener('mousemove', handleMouseMove)
      canvas.removeEventListener('mouseup', handleMouseUp)
    }
  }, [handleMouseDown, handleMouseMove, handleMouseUp])


  // Расчет суммы заказа
  const calculateOrderTotal = useCallback(() => {
    let total = 0
    const orderItems = []

    objects.forEach((obj) => {
      let price = 0
      if (obj.type === 'model') {
        price = OBJECT_PRICES.model[obj.modelName] || 400
      } else {
        price = OBJECT_PRICES[obj.type] || 10
      }
      total += price
      orderItems.push({
        id: obj.id,
        name: obj.type === 'model' 
          ? obj.modelName || '3D Модель'
          : OBJECT_TYPES.find(t => t.id === obj.type)?.name || obj.type,
        price: price
      })
    })

    return { total, items: orderItems }
  }, [objects])

  // Обработка оформления заказа
  const handleOrderClick = useCallback(() => {
    if (objects.length === 0) {
      alert('Добавьте объекты на сцену перед оформлением заказа')
      return
    }
    setShowOrderModal(true)
    // Сбрасываем поля при открытии модального окна
    setCustomerName('')
    setCustomerPhone('')
    setPhoneError('')
  }, [objects])

  // Форматирование телефона в формате +375 (44) 123-45-66
  const formatPhoneNumber = useCallback((value) => {
    // Удаляем все нецифровые символы, кроме +
    let digits = value.replace(/[^\d+]/g, '')
    
    // Если начинается не с +375, добавляем +375
    if (!digits.startsWith('+375')) {
      // Если начинается с 375, добавляем +
      if (digits.startsWith('375')) {
        digits = '+' + digits
      } else if (digits.startsWith('80') || digits.startsWith('0')) {
        // Если начинается с 80 или 0, заменяем на +375
        digits = '+375' + digits.substring(2)
      } else if (digits.length > 0 && !digits.startsWith('+')) {
        // Если есть цифры, но нет +, добавляем +375
        digits = '+375' + digits
      } else if (digits.length === 0) {
        return ''
      } else {
        digits = '+375' + digits.replace(/^\+/, '')
      }
    }
    
    // Ограничиваем длину (максимум 13 цифр после +375)
    const phoneDigits = digits.replace(/\D/g, '')
    if (phoneDigits.length > 13) {
      digits = '+375' + phoneDigits.substring(3, 13)
    }
    
    // Форматируем: +375 (XX) XXX-XX-XX
    if (digits.length <= 4) {
      return digits // +375
    } else if (digits.length <= 7) {
      return digits.substring(0, 4) + ' (' + digits.substring(4)
    } else if (digits.length <= 10) {
      return digits.substring(0, 4) + ' (' + digits.substring(4, 6) + ') ' + digits.substring(6)
    } else if (digits.length <= 12) {
      return digits.substring(0, 4) + ' (' + digits.substring(4, 6) + ') ' + digits.substring(6, 9) + '-' + digits.substring(9)
    } else {
      return digits.substring(0, 4) + ' (' + digits.substring(4, 6) + ') ' + digits.substring(6, 9) + '-' + digits.substring(9, 11) + '-' + digits.substring(11, 13)
    }
  }, [])

  // Обработка изменения телефона
  const handlePhoneChange = useCallback((e) => {
    const formatted = formatPhoneNumber(e.target.value)
    setCustomerPhone(formatted)
    
    // Очищаем ошибку при вводе
    if (phoneError) {
      setPhoneError('')
    }
    
    // Валидация в реальном времени (опционально)
    if (formatted.length > 0) {
      const phoneDigits = formatted.replace(/\D/g, '')
      if (phoneDigits.length > 0 && (!phoneDigits.startsWith('375') || phoneDigits.length !== 12)) {
        // Не показываем ошибку пока пользователь вводит
        // Только если поле заполнено и формат неверный
        if (formatted.length >= 10) {
          setPhoneError('Введите корректный номер в формате +375 (XX) XXX-XX-XX')
        }
      } else {
        setPhoneError('')
      }
    }
  }, [formatPhoneNumber, phoneError])

  // Обработка оплаты
  const handlePayment = useCallback(() => {
    // Валидация полей
    if (!customerName.trim()) {
      alert('Пожалуйста, введите ваше имя')
      return
    }
    
    if (!customerPhone.trim()) {
      alert('Пожалуйста, введите ваш телефон')
      return
    }
    
    // Валидация телефона в формате +375 (XX) XXX-XX-XX (12 цифр после +375)
    const phoneDigits = customerPhone.replace(/\D/g, '')
    if (!phoneDigits.startsWith('375') || phoneDigits.length !== 12) {
      setPhoneError('Введите корректный номер в формате +375 (XX) XXX-XX-XX')
      return
    }
    
    // Очищаем ошибку если валидация прошла
    setPhoneError('')
    
    setShowOrderModal(false)
    
    // Создаем красивый Alert с информацией о покупателе
    const orderTotal = calculateOrderTotal().total
    const alertDiv = document.createElement('div')
    alertDiv.className = 'payment-alert'
    alertDiv.innerHTML = `
      <div class="payment-alert-content">
        <div class="payment-alert-icon">✓</div>
        <h2 class="payment-alert-title">Оплата успешно произведена!</h2>
        <p class="payment-alert-message">
          Спасибо за ваш заказ, ${customerName}!<br/>
          Мы свяжемся с вами по телефону ${customerPhone} для уточнения деталей.<br/>
          Сумма заказа: $${orderTotal}
        </p>
        <button class="payment-alert-button" onclick="this.closest('.payment-alert').remove()">Закрыть</button>
      </div>
    `
    document.body.appendChild(alertDiv)
    
    // Автоматическое удаление через 5 секунд
    setTimeout(() => {
      if (alertDiv.parentNode) {
        alertDiv.remove()
      }
    }, 5000)
    
    // Сбрасываем поля после оплаты
    setCustomerName('')
    setCustomerPhone('')
  }, [customerName, customerPhone, calculateOrderTotal])

  // Обновление цвета пола
  const handleFloorColorChange = useCallback((colorValue) => {
    setFloorColor(colorValue)
    if (floorMaterialRef.current) {
      floorMaterialRef.current.color.set(colorValue)
    }
  }, [])

  return (
    <div className="scene-container">
      <div ref={mountRef} className="scene-mount" />
      <div className={`side-menu ${isMenuOpen ? 'open' : 'closed'}`}>
        <button 
          className="menu-toggle"
          onClick={() => setIsMenuOpen(!isMenuOpen)}
        >
          {isMenuOpen ? '◀' : '▶'}
        </button>
        <div className="menu-content">
          <h3 className="menu-title">Настройки сцены</h3>
          
          {/* Вкладки */}
          <div className="menu-tabs">
            <button
              className={`menu-tab ${activeTab === 'primitives' ? 'active' : ''}`}
              onClick={() => setActiveTab('primitives')}
            >
              Примитивы
            </button>
            <button
              className={`menu-tab ${activeTab === 'models' ? 'active' : ''}`}
              onClick={() => setActiveTab('models')}
            >
              3D Модели
            </button>
          </div>

          {/* Содержимое вкладки примитивов */}
          {activeTab === 'primitives' && (
            <>
              <div className="menu-section">
                <label className="menu-label">Тип объекта:</label>
                <select
                  className="menu-select"
                  value={selectedObjectType}
                  onChange={(e) => setSelectedObjectType(e.target.value)}
                >
                  {OBJECT_TYPES.map((type) => (
                    <option key={type.id} value={type.id}>
                      {type.icon} {type.name}
                    </option>
                  ))}
                </select>
              </div>

              <button 
                onClick={addObject} 
                className="add-object-button"
                disabled={isLoadingModel}
              >
                Добавить объект
              </button>
            </>
          )}

          {/* Содержимое вкладки 3D моделей */}
          {activeTab === 'models' && (
            <>
              <div className="menu-section">
                <label className="menu-label">3D Модель:</label>
                <select
                  className="menu-select"
                  value={selectedModel?.id || ''}
                  onChange={(e) => {
                    const model = AVAILABLE_MODELS.find(m => m.id === e.target.value)
                    setSelectedModel(model || null)
                  }}
                >
                  <option value="">Выберите модель</option>
                  {AVAILABLE_MODELS.map((model) => (
                    <option key={model.id} value={model.id}>
                      {model.icon} {model.name}
                    </option>
                  ))}
                </select>
              </div>

              <button 
                onClick={addModel} 
                className="add-object-button"
                disabled={!selectedModel || isLoadingModel}
              >
                {isLoadingModel ? 'Загрузка...' : 'Добавить модель'}
              </button>
            </>
          )}

          {/* Общие настройки */}
          <div className="menu-section" style={{ marginTop: '20px', borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: '20px' }}>
            <label className="menu-label">Цвет поля:</label>
            <select
              className="menu-select"
              value={floorColor}
              onChange={(e) => handleFloorColorChange(e.target.value)}
            >
              {FLOOR_COLORS.map((color) => (
                <option key={color.id} value={color.value}>
                  {color.name}
                </option>
              ))}
            </select>
          </div>
          
          {/* Кнопка оформления заказа */}
          <div className="menu-section" style={{ marginTop: '30px', paddingTop: '20px', borderTop: '1px solid rgba(255, 255, 255, 0.1)' }}>
            <button 
              onClick={handleOrderClick}
              className="order-button"
              disabled={objects.length === 0}
            >
              Оформить заказ
            </button>
          </div>
          
          {/* Логотип */}
          <div className="menu-logo">
            <p className="logo-text">Модульные дома</p>
            <img src={logo} alt="Logo" className="logo-image" />
          </div>
        </div>
      </div>

      {/* Модальное окно заказа */}
      {showOrderModal && (
        <div className="order-modal-overlay" onClick={() => setShowOrderModal(false)}>
          <div className="order-modal" onClick={(e) => e.stopPropagation()}>
            <div className="order-modal-header">
              <h2>Оформление заказа</h2>
              <button 
                className="order-modal-close"
                onClick={() => setShowOrderModal(false)}
              >
                ×
              </button>
            </div>
            <div className="order-modal-body">
              <div className="order-items">
                <h3>Состав заказа:</h3>
                {calculateOrderTotal().items.map((item) => {
                  const obj = objects.find(o => o.id === item.id)
                  const objectType = OBJECT_TYPES.find(t => t.id === obj?.type)
                  const isModel = obj?.type === 'model'
                  const displayIcon = isModel 
                    ? AVAILABLE_MODELS.find(m => m.name === obj?.modelName)?.icon || '🏠'
                    : objectType?.icon || '⬜'
                  
                  return (
                    <div key={item.id} className="order-item">
                      <span className="order-item-icon">{displayIcon}</span>
                      <span className="order-item-name">{item.name}</span>
                      <span className="order-item-price">${item.price}</span>
                      <button
                        className="order-item-delete-button"
                        onClick={() => removeObject(item.id)}
                        title="Удалить из заказа"
                      >
                        ×
                      </button>
                    </div>
                  )
                })}
              </div>
              <div className="order-total">
                <div className="order-total-label">Итого:</div>
                <div className="order-total-amount">${calculateOrderTotal().total}</div>
              </div>
              
              {/* Поля для контактной информации */}
              <div className="order-customer-info">
                <h3>Контактная информация</h3>
                <div className="order-input-group">
                  <label className="order-input-label">Имя *</label>
                  <input
                    type="text"
                    className="order-input"
                    placeholder="Введите ваше имя"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    required
                  />
                </div>
                <div className="order-input-group">
                  <label className="order-input-label">Телефон *</label>
                  <input
                    type="tel"
                    className={`order-input ${phoneError ? 'order-input-error' : ''}`}
                    placeholder="+375 (44) 123-45-66"
                    value={customerPhone}
                    onChange={handlePhoneChange}
                    required
                  />
                  {phoneError && (
                    <span className="order-input-error-message">{phoneError}</span>
                  )}
                </div>
              </div>
            </div>
            <div className="order-modal-footer">
              <button 
                className="order-cancel-button"
                onClick={() => setShowOrderModal(false)}
              >
                Отмена
              </button>
              <button 
                className="order-pay-button"
                onClick={handlePayment}
              >
                Оплатить
              </button>
            </div>
          </div>
        </div>
      )}
      <div className="controls">
        <div className="floor-size-control">
          <label className="floor-size-label">Размер поля: {floorSize}</label>
          <input
            type="range"
            min="10"
            max="100"
            step="5"
            value={floorSize}
            onChange={handleFloorSizeChange}
            className="floor-size-slider"
          />
        </div>
        <button onClick={toggle2DMode} className="control-button">
          {is2DMode ? '3D вид' : '2D вид'}
        </button>
      </div>
      {/* Панель со списком объектов */}
      <div className="objects-panel">
        <h3 className="objects-panel-title">Объекты на сцене</h3>
        <div className="objects-list">
          {objects.length === 0 ? (
            <p className="objects-empty">Нет объектов</p>
          ) : (
            objects.map((obj) => {
              const objectType = OBJECT_TYPES.find(t => t.id === obj.type)
              const isModel = obj.type === 'model'
              const displayName = isModel 
                ? obj.modelName || '3D Модель'
                : objectType?.name || obj.type || 'Объект'
              const displayIcon = isModel 
                ? AVAILABLE_MODELS.find(m => m.name === obj.modelName)?.icon || '🏠'
                : objectType?.icon || '⬜'
              
              return (
                <div key={obj.id} className="object-item">
                  <div className="object-info">
                    <span className="object-icon">{displayIcon}</span>
                    <span className="object-name">{displayName}</span>
                  </div>
                  <button
                    className="object-delete-button"
                    onClick={() => removeObject(obj.id)}
                    title="Удалить объект"
                  >
                    ×
                  </button>
                </div>
              )
            })
          )}
        </div>
        <div className="objects-panel-footer">
          <div className="objects-count">
            Всего: {objects.length}
          </div>
          {objects.length > 0 && (
            <button
              className="objects-delete-all-button"
              onClick={removeAllObjects}
              title="Удалить все объекты"
            >
              Удалить все
            </button>
          )}
        </div>
      </div>

      {!is2DMode && (
        <div className={`info-panel ${isInfoPanelCollapsed ? 'collapsed' : ''}`}>
          <div className="info-panel-header" onClick={() => setIsInfoPanelCollapsed(!isInfoPanelCollapsed)}>
            <span>Управление сценой</span>
            <span className="info-panel-toggle">{isInfoPanelCollapsed ? '▼' : '▲'}</span>
          </div>
          {!isInfoPanelCollapsed && (
            <div className="info-panel-content">
              <p>• Левая кнопка мыши - перетаскивание объектов</p>
              <p>• Правая кнопка мыши - вращение сцены</p>
              <p>• Колесо мыши - масштабирование</p>
              <p>• Средняя кнопка - масштабирование</p>
            </div>
          )}
        </div>
      )}
      {is2DMode && (
        <div className={`info-panel ${isInfoPanelCollapsed ? 'collapsed' : ''}`}>
          <div className="info-panel-header" onClick={() => setIsInfoPanelCollapsed(!isInfoPanelCollapsed)}>
            <span>Режим 2D: вид сверху</span>
            <span className="info-panel-toggle">{isInfoPanelCollapsed ? '▼' : '▲'}</span>
          </div>
        </div>
      )}

      {/* Кастомный Alert о нехватке места */}
      {showFloorAlert && (
        <div className="floor-alert-overlay" onClick={() => setShowFloorAlert(false)}>
          <div className="floor-alert" onClick={(e) => e.stopPropagation()}>
            <div className="floor-alert-header">
              <h3>Место на поле закончилось</h3>
              <button 
                className="floor-alert-close"
                onClick={() => setShowFloorAlert(false)}
              >
                ×
              </button>
            </div>
            <div className="floor-alert-body">
              <div className="floor-alert-icon">⚠️</div>
              <p className="floor-alert-message">
                {floorAlertMessage.split('\n').map((line, index) => (
                  <React.Fragment key={index}>
                    {line}
                    {index < floorAlertMessage.split('\n').length - 1 && <br />}
                  </React.Fragment>
                ))}
              </p>
            </div>
            <div className="floor-alert-footer">
              <button 
                className="floor-alert-button"
                onClick={() => setShowFloorAlert(false)}
              >
                Понятно
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default Scene3D
