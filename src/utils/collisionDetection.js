/**
 * Утилиты для обнаружения коллизий между объектами
 */

import * as THREE from 'three'

/**
 * Проверяет пересечение двух bounding boxes
 */
export function checkBoxCollision(box1, box2) {
  return (
    box1.min.x < box2.max.x &&
    box1.max.x > box2.min.x &&
    box1.min.y < box2.max.y &&
    box1.max.y > box2.min.y &&
    box1.min.z < box2.max.z &&
    box1.max.z > box2.min.z
  )
}

/**
 * Получает bounding box объекта в мировых координатах
 */
export function getWorldBoundingBox(mesh) {
  const box = new THREE.Box3()
  box.setFromObject(mesh)
  return box
}

/**
 * Проверяет, находится ли точка выше уровня пола
 */
export function isAboveFloor(y, floorLevel, objectHeight) {
  return y - objectHeight / 2 >= floorLevel
}

/**
 * Находит свободную позицию для нового объекта
 * Поиск начинается с центра и расширяется наружу
 */
export function findFreePosition(existingObjects, floorLevel, objectSize = 1, floorSize = 50) {
  const maxRadius = Math.min(floorSize / 2 - 1, 15) // Ограничиваем радиус поиска
  const spacing = objectSize * 1.5
  const testY = floorLevel + objectSize / 2
  
  // Сначала проверяем центр
  const centerBox = new THREE.Box3(
    new THREE.Vector3(-objectSize / 2, testY - objectSize / 2, -objectSize / 2),
    new THREE.Vector3(objectSize / 2, testY + objectSize / 2, objectSize / 2)
  )
  
  let collision = false
  for (const obj of existingObjects) {
    const objBox = getWorldBoundingBox(obj.mesh)
    if (checkBoxCollision(centerBox, objBox)) {
      collision = true
      break
    }
  }
  
  if (!collision) {
    return new THREE.Vector3(0, testY, 0)
  }
  
  // Если центр занят, ищем по спирали от центра наружу
  // Используем более плотную сетку для лучшего покрытия
  for (let radius = spacing; radius <= maxRadius; radius += spacing) {
    // Количество точек на окружности зависит от радиуса для более плотного покрытия
    const numPoints = Math.max(8, Math.floor((2 * Math.PI * radius) / spacing))
    
    // Проверяем позиции по окружности
    for (let i = 0; i < numPoints; i++) {
      const angle = (i / numPoints) * Math.PI * 2
      const x = Math.cos(angle) * radius
      const z = Math.sin(angle) * radius
      
      // Проверяем, что позиция в пределах поля
      const halfFloorSize = floorSize / 2
      const margin = 0.5
      const halfObjSize = objectSize / 2
      if (x - halfObjSize < -halfFloorSize + margin || x + halfObjSize > halfFloorSize - margin ||
          z - halfObjSize < -halfFloorSize + margin || z + halfObjSize > halfFloorSize - margin) {
        continue
      }
      
      // Округляем для более аккуратной сетки
      const roundedX = Math.round(x * 10) / 10
      const roundedZ = Math.round(z * 10) / 10
      
      const testBox = new THREE.Box3(
        new THREE.Vector3(roundedX - objectSize / 2, testY - objectSize / 2, roundedZ - objectSize / 2),
        new THREE.Vector3(roundedX + objectSize / 2, testY + objectSize / 2, roundedZ + objectSize / 2)
      )
      
      collision = false
      for (const obj of existingObjects) {
        const objBox = getWorldBoundingBox(obj.mesh)
        if (checkBoxCollision(testBox, objBox)) {
          collision = true
          break
        }
      }
      
      if (!collision) {
        return new THREE.Vector3(roundedX, testY, roundedZ)
      }
    }
  }
  
  // Если спираль не дала результатов, пробуем сетку по всему полю
  const halfFloorSize = floorSize / 2
  const margin = 0.5
  const gridSpacing = objectSize * 1.2
  const gridStart = -halfFloorSize + margin + objectSize / 2
  const gridEnd = halfFloorSize - margin - objectSize / 2
  
  for (let x = gridStart; x <= gridEnd; x += gridSpacing) {
    for (let z = gridStart; z <= gridEnd; z += gridSpacing) {
      const roundedX = Math.round(x * 10) / 10
      const roundedZ = Math.round(z * 10) / 10
      
      const testBox = new THREE.Box3(
        new THREE.Vector3(roundedX - objectSize / 2, testY - objectSize / 2, roundedZ - objectSize / 2),
        new THREE.Vector3(roundedX + objectSize / 2, testY + objectSize / 2, roundedZ + objectSize / 2)
      )
      
      collision = false
      for (const obj of existingObjects) {
        const objBox = getWorldBoundingBox(obj.mesh)
        if (checkBoxCollision(testBox, objBox)) {
          collision = true
          break
        }
      }
      
      if (!collision) {
        return new THREE.Vector3(roundedX, testY, roundedZ)
      }
    }
  }
  
  // Если все еще не найдено, возвращаем null
  // Это означает, что поле полностью заполнено
  return null
}

/**
 * Проверяет коллизии объекта со всеми остальными объектами
 */
export function checkObjectCollisions(mesh, otherObjects, floorLevel) {
  const meshBox = getWorldBoundingBox(mesh)
  const objectHeight = meshBox.max.y - meshBox.min.y
  
  // Проверка уровня пола
  if (!isAboveFloor(mesh.position.y, floorLevel, objectHeight)) {
    return { collision: true, reason: 'floor' }
  }
  
  // Проверка коллизий с другими объектами
  for (const obj of otherObjects) {
    if (obj.mesh !== mesh) {
      const objBox = getWorldBoundingBox(obj.mesh)
      if (checkBoxCollision(meshBox, objBox)) {
        return { collision: true, reason: 'object', otherObject: obj }
      }
    }
  }
  
  return { collision: false }
}

/**
 * Находит позицию для установки объекта на другой объект
 * Корректно обрабатывает вертикальное позиционирование и касание граней
 */
export function findStackPosition(mesh, targetObject, floorLevel) {
  const targetBox = getWorldBoundingBox(targetObject.mesh)
  const meshBox = getWorldBoundingBox(mesh)
  const objectHeight = meshBox.max.y - meshBox.min.y
  
  // Устанавливаем объект точно на верхнюю грань целевого объекта
  // targetBox.max.y - это верхняя грань целевого объекта
  // objectHeight / 2 - это половина высоты перетаскиваемого объекта
  // Результат: нижняя грань перетаскиваемого объекта касается верхней грани целевого
  const newY = targetBox.max.y + objectHeight / 2
  
  return new THREE.Vector3(
    mesh.position.x,
    newY,
    mesh.position.z
  )
}

/**
 * Проверяет, находится ли объект над другим объектом по горизонтали (X и Z)
 * и может ли быть установлен на него
 */
export function canStackOn(draggedBox, targetBox, tolerance = 0.1) {
  // Проверяем пересечение по X и Z осям
  const xOverlap = draggedBox.min.x < targetBox.max.x && draggedBox.max.x > targetBox.min.x
  const zOverlap = draggedBox.min.z < targetBox.max.z && draggedBox.max.z > targetBox.min.z
  
  if (!xOverlap || !zOverlap) {
    return false
  }
  
  // Проверяем, что перетаскиваемый объект находится выше целевого
  // или может быть установлен на него
  const draggedBottom = draggedBox.min.y
  const targetTop = targetBox.max.y
  
  // Если объект находится близко к верхней грани или выше, его можно установить
  return draggedBottom >= targetTop - tolerance || draggedBottom <= targetTop + tolerance
}

/**
 * Находит ближайший объект под перетаскиваемым объектом для стекирования
 * Проверяет горизонтальное пересечение и выбирает самый высокий объект под перетаскиваемым
 */
export function findObjectBelow(draggedMesh, otherObjects, floorLevel) {
  const draggedBox = getWorldBoundingBox(draggedMesh)
  let bestTarget = null
  let highestTop = -Infinity
  
  for (const obj of otherObjects) {
    if (obj.mesh === draggedMesh) continue
    
    const objBox = getWorldBoundingBox(obj.mesh)
    
    // Проверяем горизонтальное пересечение (X и Z)
    const xOverlap = draggedBox.min.x < objBox.max.x && draggedBox.max.x > objBox.min.x
    const zOverlap = draggedBox.min.z < objBox.max.z && draggedBox.max.z > objBox.min.z
    
    if (xOverlap && zOverlap) {
      // Объект находится под перетаскиваемым (верхняя грань объекта ниже нижней грани перетаскиваемого)
      // Или объект находится близко снизу (в пределах разумного расстояния для стекирования)
      const distance = draggedBox.min.y - objBox.max.y
      
      // Если объект находится под перетаскиваемым или очень близко снизу
      // Выбираем самый высокий объект для стекирования
      if (distance >= -0.2 && objBox.max.y > highestTop) {
        highestTop = objBox.max.y
        bestTarget = obj
      }
    }
  }
  
  return bestTarget
}

/**
 * Находит объект, над которым перетаскивается куб (для автоматического стекирования)
 * Проверяет горизонтальное пересечение независимо от высоты
 */
export function findObjectToStackOn(draggedMesh, otherObjects, currentY) {
  const draggedBox = getWorldBoundingBox(draggedMesh)
  let bestTarget = null
  let highestTop = -Infinity
  
  for (const obj of otherObjects) {
    if (obj.mesh === draggedMesh) continue
    
    const objBox = getWorldBoundingBox(obj.mesh)
    
    // Проверяем горизонтальное пересечение (X и Z)
    const xOverlap = draggedBox.min.x < objBox.max.x && draggedBox.max.x > objBox.min.x
    const zOverlap = draggedBox.min.z < objBox.max.z && draggedBox.max.z > objBox.min.z
    
    if (xOverlap && zOverlap) {
      // Если объект находится ниже текущей позиции перетаскиваемого куба
      // и является самым высоким под ним, выбираем его для стекирования
      if (objBox.max.y < currentY && objBox.max.y > highestTop) {
        highestTop = objBox.max.y
        bestTarget = obj
      }
    }
  }
  
  return bestTarget
}

/**
 * Находит ближайший объект под кубом для опускания
 * Используется когда куб покидает зону другого куба и должен опуститься
 * Ищет все объекты под кубом по горизонтали (X и Z), независимо от вертикального расстояния
 */
export function findNearestObjectBelow(draggedMesh, otherObjects, floorLevel) {
  const draggedBox = getWorldBoundingBox(draggedMesh)
  
  let bestTarget = null
  let highestTop = -Infinity
  
  for (const obj of otherObjects) {
    if (obj.mesh === draggedMesh) continue
    
    const objBox = getWorldBoundingBox(obj.mesh)
    
    // Проверяем горизонтальное пересечение (X и Z)
    const xOverlap = draggedBox.min.x < objBox.max.x && draggedBox.max.x > objBox.min.x
    const zOverlap = draggedBox.min.z < objBox.max.z && draggedBox.max.z > objBox.min.z
    
    if (xOverlap && zOverlap) {
      // Объект находится под перетаскиваемым (верхняя грань объекта ниже нижней грани перетаскиваемого)
      // Выбираем самый высокий объект под кубом
      if (objBox.max.y < draggedBox.min.y && objBox.max.y > highestTop) {
        highestTop = objBox.max.y
        bestTarget = obj
      }
    }
  }
  
  return bestTarget
}
